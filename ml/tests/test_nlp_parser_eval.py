"""Tests for the parser evaluation, against a stub of the web application."""

from __future__ import annotations

import json
import threading
import urllib.parse
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import Any

import pytest
from hedonix_ml.evaluation.nlp_parser import (
    PASSWORD_VARIABLE,
    NlpParserEvalExample,
    ParserClient,
    build_report,
    collect_responses,
    is_field_correct,
    is_field_exact,
    load_examples,
    main,
    score_parser_outputs,
)

EMAIL = "demo@hedonix.local"
PASSWORD = "stub-password"


class _WebApplicationStub(BaseHTTPRequestHandler):
    """The four routes the script uses, with a cookie session."""

    def log_message(self, *_args: object) -> None:
        return

    def _reply(self, status: int, body: Any, cookie: str | None = None) -> None:
        self.send_response(status)
        self.send_header("content-type", "application/json")
        if cookie:
            self.send_header("set-cookie", f"{cookie}; Path=/; HttpOnly")
        self.end_headers()
        self.wfile.write(json.dumps(body).encode())

    def _signed_in(self) -> bool:
        return "session=valid" in (self.headers.get("cookie") or "")

    def do_GET(self) -> None:
        if self.path == "/api/auth/csrf":
            self._reply(200, {"csrfToken": "token"}, cookie="csrf=token")
        else:
            self._reply(200, {"user": {"email": EMAIL}} if self._signed_in() else None)

    def do_POST(self) -> None:
        body = self.rfile.read(int(self.headers["content-length"])).decode()
        if self.path == "/api/auth/callback/credentials":
            form = dict(urllib.parse.parse_qsl(body))
            valid = form == {"csrfToken": "token", "email": EMAIL, "password": PASSWORD}
            self._reply(200, {"url": "/"}, cookie="session=valid" if valid else None)
        elif not self._signed_in():
            self._reply(401, {"ok": False, "error": {"code": "invalid_request"}})
        elif "timeout" in body:
            error = {"ok": False, "error": {"code": "parse_timeout"}, "latency_ms": 9000}
            self._reply(504, error)
        else:
            fields = {"BedroomAbvGr": 3}
            self._reply(
                200, {"ok": True, "model": "stub", "latency_ms": 1500, "parsed_fields": fields}
            )


@pytest.fixture
def base_url() -> Iterator[str]:
    server = HTTPServer(("127.0.0.1", 0), _WebApplicationStub)
    thread = threading.Thread(target=server.serve_forever)
    thread.start()
    yield f"http://127.0.0.1:{server.server_port}"
    server.shutdown()
    thread.join()
    server.server_close()


def _example(name: str, description: str = "Three bedrooms.") -> NlpParserEvalExample:
    return NlpParserEvalExample(
        id=name, description=description, ground_truth={"BedroomAbvGr": 3, "FullBath": 2}
    )


def test_numeric_fields_allow_relative_tolerance() -> None:
    assert is_field_correct("GrLivArea", 1_850, 1_800)
    assert not is_field_correct("GrLivArea", 2_100, 1_800)


def test_small_counts_and_years_allow_one_unit_tolerance() -> None:
    assert is_field_correct("BedroomAbvGr", 4, 3)
    assert not is_field_correct("BedroomAbvGr", 5, 3)
    assert is_field_correct("YearBuilt", 1996, 1995)
    assert not is_field_correct("YearBuilt", 2000, 1995)


def test_categorical_fields_require_exact_canonical_match() -> None:
    assert is_field_correct("Neighborhood", "NAmes", "NAmes")
    assert is_field_correct("GarageType", "NA", "?")
    assert not is_field_correct("Neighborhood", "North Ames", "NAmes")


def test_exact_values_allow_no_tolerance() -> None:
    assert is_field_correct("YearBuilt", 1996, 1995)
    assert not is_field_exact("YearBuilt", 1996, 1995)
    assert is_field_exact("YearBuilt", "1995", 1995)
    assert is_field_exact("MSSubClass", 60, "60")


def test_stated_and_unstated_fields_are_counted_apart() -> None:
    example = NlpParserEvalExample(
        id="a",
        description="A 3 bedroom townhouse of 1,800 sq ft in North Ames, without basement.",
        ground_truth={
            "Neighborhood": "NAmes",
            "BedroomAbvGr": 3,
            "GrLivArea": 1800,
            "TotalBsmtSF": 0,
            "BsmtQual": "NA",
        },
        implied_fields=frozenset({"BsmtQual"}),
        not_scored=frozenset({"BldgType"}),
    )
    answer = {
        "Neighborhood": "NAmes",
        "GrLivArea": 1700,
        "BsmtQual": "NA",
        "BldgType": "TwnhsE",
        "Functional": "Typ",
        "LotArea": None,
    }

    report = score_parser_outputs([example], {"a": answer})

    assert report["returned_fields"] == 5
    assert report["stated"] == {
        "expected": 5,
        "returned": 3,
        "exact": 2,
        "recall": 2 / 5,
        "accuracy": 2 / 3,
        "implied": {"expected": 1, "returned": 1, "exact": 1, "recall": 1.0, "accuracy": 1.0},
    }
    assert report["unstated"] == {"returned": 1, "by_field": {"Functional": 1}}
    assert report["not_scored"] == {"returned": 1}
    assert report["omitted_by_field"] == {
        "BedroomAbvGr": {"omitted": 1, "expected": 1},
        "TotalBsmtSF": {"omitted": 1, "expected": 1},
    }
    assert report["wrong_by_field"] == {"GrLivArea": 1}


def test_dataset_row_checks_the_unstated_values() -> None:
    example = NlpParserEvalExample(
        id="a",
        description="Three bedrooms.",
        ground_truth={"BedroomAbvGr": 3, "FullBath": 2, "BsmtFinSF1": 500},
        stated_fields=frozenset({"BedroomAbvGr"}),
    )

    report = score_parser_outputs(
        [example], {"a": {"BedroomAbvGr": 3, "FullBath": 2, "BsmtFinSF1": 0}}
    )

    assert (report["stated"]["expected"], report["stated"]["recall"]) == (1, 1.0)
    assert report["unstated"]["returned"] == 2
    assert report["unstated"]["equal_to_dataset_row"] == 1
    assert report["all_returned_within_tolerance"] == 2 / 3


def test_sign_in_is_required(base_url: str) -> None:
    with pytest.raises(PermissionError, match="sign-in failed"):
        ParserClient(base_url).sign_in(EMAIL, "wrong")


def test_client_rejects_other_schemes() -> None:
    with pytest.raises(ValueError, match="http or https"):
        ParserClient("file:///tmp/parser")


def test_interrupted_runs_continue_where_they_stopped(base_url: str, tmp_path: Path) -> None:
    client = ParserClient(base_url)
    client.sign_in(EMAIL, PASSWORD)
    path = tmp_path / "responses.jsonl"
    earlier = {"id": "a", "ok": True, "latency_ms": 500, "parsed_fields": {"BedroomAbvGr": 9}}
    path.write_text(json.dumps(earlier) + "\n", encoding="utf-8")

    rows = collect_responses(client, [_example("a"), _example("b")], path)

    assert [row["id"] for row in rows] == ["a", "b"]
    assert rows[0]["parsed_fields"] == {"BedroomAbvGr": 9}
    assert len(path.read_text(encoding="utf-8").splitlines()) == 2


def test_rejected_requests_stop_the_run(base_url: str, tmp_path: Path) -> None:
    with pytest.raises(RuntimeError, match="invalid_request"):
        collect_responses(ParserClient(base_url), [_example("a")], tmp_path / "responses.jsonl")


def test_report_counts_failures_and_latency(base_url: str, tmp_path: Path) -> None:
    client = ParserClient(base_url)
    client.sign_in(EMAIL, PASSWORD)
    examples = [_example("a"), _example("b", "timeout")]

    report = build_report(examples, collect_responses(client, examples, tmp_path / "r.jsonl"))

    assert report["failed_requests"] == 1
    assert report["stated"]["expected"] == 4
    assert report["stated"]["returned"] == 1
    assert report["omitted_by_field"]["FullBath"] == {"omitted": 2, "expected": 2}
    assert report["first_answer_utc"] <= report["last_answer_utc"]
    assert report["latency_seconds"] == {"median": 1.5, "p95": 1.5, "max": 1.5}


def test_cli_writes_the_report_and_applies_the_recall_floor(
    base_url: str,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    examples_path = tmp_path / "examples.jsonl"
    row = {
        "id": "a",
        "description": "Five bedrooms, one bath.",
        "ground_truth": {"BedroomAbvGr": 5},
        "not_scored": ["HalfBath"],
    }
    examples_path.write_text(json.dumps(row) + "\n", encoding="utf-8")
    [example] = load_examples(examples_path)
    assert example.ground_truth == {"BedroomAbvGr": 5}
    assert example.not_scored == {"HalfBath"}
    monkeypatch.setenv(PASSWORD_VARIABLE, PASSWORD)
    output = tmp_path / "report.json"

    exit_code = main(
        [
            *("--examples", str(examples_path)),
            *("--base-url", base_url),
            *("--responses", str(tmp_path / "responses.jsonl")),
            *("--output", str(output)),
        ]
    )

    report = json.loads(output.read_text(encoding="utf-8"))
    assert exit_code == 1
    assert report["model"] == "stub"
    assert report["stated"]["recall"] == 0.0
    assert report["wrong_by_field"] == {"BedroomAbvGr": 1}


def test_accuracy_is_undefined_without_returned_fields() -> None:
    example = NlpParserEvalExample(id="a", description="", ground_truth={"YearBuilt": 1990})

    stated = score_parser_outputs([example], {"a": {}})["stated"]

    assert stated["recall"] == 0.0
    assert stated["accuracy"] is None
