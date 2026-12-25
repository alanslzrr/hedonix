"""Evaluation of the description parser through the running web application.

The script signs in as the demo user, posts every description to
``/api/parse`` and scores the returned fields against the expected ones.
Responses are appended to a JSON Lines file, so an interrupted run continues
where it stopped. The commands are in ``ml/evals/nlp_parser/README.md``.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from http.cookiejar import CookieJar
from pathlib import Path
from typing import Any, cast

import numpy as np

from hedonix_ml.constants import NA_AS_CATEGORY, NUMERIC_BUT_CATEGORICAL, NUMERIC_ORDINAL_FEATURES
from hedonix_ml.io.schema import Schema

DEFAULT_EMAIL = "demo@hedonix.local"
PASSWORD_VARIABLE = "HEDONIX_EVAL_PASSWORD"  # noqa: S105 - the name of a variable, not a password

_SCHEMA = Schema.default()
_FEATURES = frozenset(_SCHEMA.all_features)
_NUMERIC_EVAL_FEATURES = (
    frozenset((*_SCHEMA.numeric, *_SCHEMA.temporal, *NUMERIC_ORDINAL_FEATURES))
    - NUMERIC_BUT_CATEGORICAL
)


@dataclass(frozen=True, slots=True)
class NlpParserEvalExample:
    """One description with its labels.

    Attributes:
        id: Identifier of the example.
        description: Text sent to the parser.
        ground_truth: Expected value of each field that the text states.
        stated_fields: Restricts the expected fields when ``ground_truth`` is a
            complete dataset row. The other values then only serve to check
            what the parser returns without evidence in the text.
        implied_fields: Expected fields whose value follows from the text
            without being written in it, such as the basement quality of a
            home without a basement.
        not_scored: Fields that the text mentions but that admit more than one
            code. They count neither for nor against the parser.
    """

    id: str
    description: str
    ground_truth: dict[str, Any]
    stated_fields: frozenset[str] | None = None
    implied_fields: frozenset[str] = frozenset()
    not_scored: frozenset[str] = frozenset()

    def expected(self) -> dict[str, Any]:
        """Fields that the parser should return, with their value."""
        return {
            field: value
            for field, value in self.ground_truth.items()
            if (self.stated_fields is None or field in self.stated_fields)
            and field in _FEATURES
            and field not in self.not_scored
            and _canonical_value(field, value) is not None
        }


@dataclass(slots=True)
class FieldScore:
    """Counts over a group of expected fields.

    Attributes:
        expected: Fields that the texts state.
        returned: Expected fields that the parser returned, with any value.
        exact: Expected fields that the parser returned with the exact value.
    """

    expected: int = 0
    returned: int = 0
    exact: int = 0

    def add(self, field: str, value: Any, expected: Any) -> None:
        """Count one expected field; ``value`` is ``None`` when it was omitted."""
        self.expected += 1
        if _canonical_value(field, value) is not None:
            self.returned += 1
            self.exact += is_field_exact(field, value, expected)

    def to_dict(self) -> dict[str, int | float | None]:
        """Counts with the recall and the accuracy of the returned values."""
        return {
            "expected": self.expected,
            "returned": self.returned,
            "exact": self.exact,
            "recall": _ratio(self.exact, self.expected),
            "accuracy": _ratio(self.exact, self.returned),
        }


def _is_missing(value: Any) -> bool:
    if value is None:
        return True
    if isinstance(value, float) and math.isnan(value):
        return True
    return isinstance(value, str) and value.strip() == ""


def _canonical_value(field: str, value: Any) -> Any:
    if _is_missing(value):
        return None
    if isinstance(value, str):
        stripped = value.strip()
        if stripped == "?":
            return "NA" if field in NA_AS_CATEGORY else None
        return stripped
    return value


def _as_float(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, int | float):
        return float(value)
    if isinstance(value, str):
        try:
            return float(value.replace(",", ""))
        except ValueError:
            return None
    return None


def _numeric_tolerance(field: str, expected: float) -> float:
    if field in _SCHEMA.temporal or field in NUMERIC_ORDINAL_FEATURES or abs(expected) <= 10:
        return 1.0
    return abs(expected) * 0.10


def is_field_correct(field: str, predicted: Any, expected: Any) -> bool:
    """Return whether one extracted field is close to its expected value.

    Categories must be equal. Numbers may differ by one unit for counts,
    years and 1-10 scales, and by 10% for areas.
    """
    predicted_value = _canonical_value(field, predicted)
    expected_value = _canonical_value(field, expected)
    if predicted_value is None or expected_value is None:
        return False

    if field in _NUMERIC_EVAL_FEATURES:
        predicted_number = _as_float(predicted_value)
        expected_number = _as_float(expected_value)
        if predicted_number is None or expected_number is None:
            return False
        return abs(predicted_number - expected_number) <= _numeric_tolerance(field, expected_number)

    return str(predicted_value) == str(expected_value)


def is_field_exact(field: str, predicted: Any, expected: Any) -> bool:
    """Return whether one extracted field equals its expected value."""
    predicted_value = _canonical_value(field, predicted)
    expected_value = _canonical_value(field, expected)
    if predicted_value is None or expected_value is None:
        return False
    if field in _NUMERIC_EVAL_FEATURES:
        return _as_float(predicted_value) == _as_float(expected_value)
    return str(predicted_value) == str(expected_value)


def _load_jsonl(path: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    with path.open(encoding="utf-8") as handle:
        for line_number, line in enumerate(handle, start=1):
            stripped = line.strip()
            if not stripped:
                continue
            parsed = json.loads(stripped)
            if not isinstance(parsed, dict):
                msg = f"{path}:{line_number} is not a JSON object"
                raise ValueError(msg)
            rows.append(cast(dict[str, Any], parsed))
    return rows


def load_examples(path: Path) -> list[NlpParserEvalExample]:
    """Load checked-in eval examples."""
    examples: list[NlpParserEvalExample] = []
    for row in _load_jsonl(path):
        examples.append(
            NlpParserEvalExample(
                id=str(row["id"]),
                description=str(row["description"]),
                ground_truth=cast(dict[str, Any], row["ground_truth"]),
                stated_fields=(frozenset(row["stated_fields"]) if "stated_fields" in row else None),
                implied_fields=frozenset(row.get("implied_fields", ())),
                not_scored=frozenset(row.get("not_scored", ())),
            )
        )
    return examples


def score_parser_outputs(
    examples: Sequence[NlpParserEvalExample],
    predictions_by_id: Mapping[str, Mapping[str, Any]],
) -> dict[str, Any]:
    """Score the returned fields.

    Fields that the text states and fields that it does not state are counted
    apart. For the first group, omissions lower the recall and wrong values
    lower the recall and the accuracy. Values of the second group have no
    evidence in the text; when the labels contain a complete dataset row, the
    report adds how many of them agree with it.
    """
    stated = FieldScore()
    implied = FieldScore()
    omitted: Counter[str] = Counter()
    wrong: Counter[str] = Counter()
    expected_by_field: Counter[str] = Counter()
    unstated: Counter[str] = Counter()
    unstated_in_row = 0
    not_scored = 0
    close = 0

    for example in examples:
        prediction = {
            field: value
            for field, value in predictions_by_id.get(example.id, {}).items()
            if field in _FEATURES and _canonical_value(field, value) is not None
        }
        expected = example.expected()
        for field, expected_value in expected.items():
            value = prediction.get(field)
            expected_by_field[field] += 1
            stated.add(field, value, expected_value)
            if field in example.implied_fields:
                implied.add(field, value, expected_value)
            if value is None:
                omitted[field] += 1
            elif not is_field_exact(field, value, expected_value):
                wrong[field] += 1

        for field, value in prediction.items():
            reference = example.ground_truth.get(field)
            close += is_field_correct(field, value, reference)
            if field in expected:
                continue
            if field in example.not_scored:
                not_scored += 1
                continue
            unstated[field] += 1
            unstated_in_row += is_field_exact(field, value, reference)

    returned = stated.returned + unstated.total() + not_scored
    report: dict[str, Any] = {
        "examples": len(examples),
        "returned_fields": returned,
        "stated": stated.to_dict(),
        "unstated": {"returned": unstated.total(), "by_field": dict(unstated.most_common())},
        "not_scored": {"returned": not_scored},
        "omitted_by_field": {
            field: {"omitted": count, "expected": expected_by_field[field]}
            for field, count in omitted.most_common()
        },
        "wrong_by_field": dict(wrong.most_common()),
    }
    if implied.expected:
        report["stated"]["implied"] = implied.to_dict()
    if any(example.stated_fields is not None for example in examples):
        report["unstated"]["equal_to_dataset_row"] = unstated_in_row
        report["all_returned_within_tolerance"] = _ratio(close, returned)
    return report


def _ratio(numerator: int, denominator: int) -> float | None:
    """Share, or ``None`` when there is nothing to divide by."""
    return numerator / denominator if denominator else None


def latency_summary(responses: Sequence[Mapping[str, Any]]) -> dict[str, float]:
    """Latency of the successful responses in seconds, as measured by the server."""
    seconds = [float(row["latency_ms"]) / 1000 for row in responses if row.get("ok")]
    if not seconds:
        return {}
    return {
        "median": round(float(np.median(seconds)), 2),
        "p95": round(float(np.percentile(seconds, 95)), 2),
        "max": round(max(seconds), 2),
    }


class ParserClient:
    """Signed-in HTTP client for the ``/api/parse`` route of the web application."""

    def __init__(self, base_url: str, *, timeout_seconds: float = 120.0) -> None:
        if urllib.parse.urlparse(base_url).scheme not in {"http", "https"}:
            msg = "the web application URL must use http or https"
            raise ValueError(msg)
        self._base_url = base_url.rstrip("/")
        self._timeout = timeout_seconds
        self._opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(CookieJar()),
        )

    def sign_in(self, email: str, password: str) -> None:
        """Open a session with the demo user's credentials."""
        csrf_token = self._send("/api/auth/csrf")["csrfToken"]
        form = {"csrfToken": csrf_token, "email": email, "password": password}
        self._send(
            "/api/auth/callback/credentials",
            data=urllib.parse.urlencode(form).encode(),
            headers={
                "content-type": "application/x-www-form-urlencoded",
                "x-auth-return-redirect": "1",
            },
        )
        if not self._send("/api/auth/session"):
            msg = f"sign-in failed for {email}"
            raise PermissionError(msg)

    def parse(self, example: NlpParserEvalExample) -> dict[str, Any]:
        """Send one description and return the response as an evaluation row."""
        body = self._send(
            "/api/parse",
            data=json.dumps({"description": example.description}).encode(),
            headers={"content-type": "application/json", "x-request-id": f"eval-{example.id}"},
        )
        return {
            "id": example.id,
            "ok": bool(body.get("ok")),
            "error": (body.get("error") or {}).get("code"),
            "model": body.get("model"),
            "latency_ms": body.get("latency_ms"),
            "answered_at_utc": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "parsed_fields": body.get("parsed_fields") or {},
        }

    def _send(
        self,
        path: str,
        *,
        data: bytes | None = None,
        headers: Mapping[str, str] | None = None,
    ) -> dict[str, Any]:
        request = urllib.request.Request(  # noqa: S310 - the scheme is checked in the constructor
            self._base_url + path,
            data=data,
            headers=dict(headers or {}),
        )
        try:
            with self._opener.open(request, timeout=self._timeout) as response:
                raw = response.read()
        except urllib.error.HTTPError as exc:
            with exc:
                raw = exc.read()
        return cast(dict[str, Any], json.loads(raw.decode("utf-8")) or {})


#: Errors that say nothing about the parser and must stop the run.
_FATAL_ERRORS = frozenset({"invalid_request", "input_too_large", "rate_limited"})


def collect_responses(
    client: ParserClient,
    examples: Sequence[NlpParserEvalExample],
    path: Path,
    *,
    time_budget_seconds: float | None = None,
) -> list[dict[str, Any]]:
    """Request the examples that ``path`` does not contain yet and append them.

    Args:
        client: Signed-in client.
        examples: Evaluation examples.
        path: JSON Lines file with one row per answered example.
        time_budget_seconds: Stop starting new requests after this time.

    Returns:
        Every row of ``path``, including those of earlier runs.
    """
    path.parent.mkdir(parents=True, exist_ok=True)
    path.touch()
    rows = _load_jsonl(path)
    answered = {row["id"] for row in rows}
    started = time.monotonic()

    with path.open("a", encoding="utf-8") as handle:
        for example in examples:
            if example.id in answered:
                continue
            if time_budget_seconds and time.monotonic() - started > time_budget_seconds:
                break
            row = client.parse(example)
            if row["error"] in _FATAL_ERRORS:
                msg = f"request {example.id} was rejected: {row['error']}"
                raise RuntimeError(msg)
            rows.append(row)
            handle.write(json.dumps(row, sort_keys=True) + "\n")
            handle.flush()
    return rows


def build_report(
    examples: Sequence[NlpParserEvalExample],
    responses: Sequence[Mapping[str, Any]],
) -> dict[str, Any]:
    """Score the responses and add the time of the run, failures and latency."""
    predictions = {str(row["id"]): row.get("parsed_fields") or {} for row in responses}
    times = sorted(str(row["answered_at_utc"]) for row in responses if row.get("answered_at_utc"))
    return {
        "first_answer_utc": times[0] if times else None,
        "last_answer_utc": times[-1] if times else None,
        "failed_requests": sum(row.get("ok") is False for row in responses),
        **score_parser_outputs(examples, predictions),
        "latency_seconds": latency_summary(responses),
    }


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Evaluate the description parser.")
    parser.add_argument("--examples", type=Path, required=True)
    parser.add_argument(
        "--responses",
        type=Path,
        required=True,
        help="JSON Lines file with the parser responses; completed when --base-url is given",
    )
    parser.add_argument("--base-url", help="URL of the running web application")
    parser.add_argument("--email", default=DEFAULT_EMAIL, help="demo user")
    parser.add_argument("--timeout-seconds", type=float, default=120.0)
    parser.add_argument("--time-budget-seconds", type=float)
    parser.add_argument("--output", type=Path, help="write the report to this JSON file")
    parser.add_argument(
        "--min-recall",
        type=float,
        default=0.70,
        help="exit with an error below this recall of the stated fields",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entry point."""
    args = _build_parser().parse_args(argv)
    examples = load_examples(args.examples)

    if args.base_url:
        client = ParserClient(args.base_url, timeout_seconds=args.timeout_seconds)
        client.sign_in(args.email, os.environ.get(PASSWORD_VARIABLE, ""))
        responses = collect_responses(
            client,
            examples,
            args.responses,
            time_budget_seconds=args.time_budget_seconds,
        )
    else:
        responses = _load_jsonl(args.responses)

    pending = len(examples) - len({row["id"] for row in responses})
    if pending:
        print(f"{pending} of {len(examples)} examples pending; run again to continue.")
        return 2

    report = {
        "model": next((row["model"] for row in responses if row.get("model")), None),
        "examples_path": args.examples.as_posix(),
        **build_report(examples, responses),
    }
    rendered = json.dumps(report, indent=2)
    print(rendered)
    if args.output:
        args.output.write_text(rendered + "\n", encoding="utf-8")
    return 0 if (report["stated"]["recall"] or 0.0) >= args.min_recall else 1


if __name__ == "__main__":
    sys.exit(main())


__all__ = [
    "FieldScore",
    "NlpParserEvalExample",
    "ParserClient",
    "build_report",
    "collect_responses",
    "is_field_correct",
    "is_field_exact",
    "latency_summary",
    "load_examples",
    "score_parser_outputs",
]
