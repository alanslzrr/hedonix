"""Consistency of the hand-written labels with the rule in ``ml/evals/nlp_parser/README.md``."""

from __future__ import annotations

from pathlib import Path

import pytest
from hedonix_ml.constants import NOMINAL_CATEGORIES, ORDINAL_OTHER_ORDERS, QUALITY_ORDER
from hedonix_ml.evaluation.nlp_parser import NlpParserEvalExample, load_examples
from hedonix_ml.evaluation.partial_input import DESCRIPTION_FIELDS
from hedonix_ml.io import Schema

SETS = Path(__file__).resolve().parents[1] / "evals" / "nlp_parser"
HAND_WRITTEN = [
    *load_examples(SETS / "natural_examples.jsonl"),
    *load_examples(SETS / "development_examples.jsonl"),
]

NO_BASEMENT = {
    **dict.fromkeys(("BsmtQual", "BsmtCond", "BsmtExposure", "BsmtFinType1", "BsmtFinType2"), "NA"),
    **dict.fromkeys(("BsmtFinSF1", "BsmtFinSF2", "BsmtUnfSF", "BsmtFullBath", "BsmtHalfBath"), 0),
}
NO_GARAGE = {
    **dict.fromkeys(("GarageType", "GarageFinish", "GarageQual", "GarageCond"), "NA"),
    "GarageArea": 0,
}


def _codes(field: str) -> frozenset[str] | None:
    if field in Schema.default().ordinal_quality:
        return frozenset(QUALITY_ORDER)
    codes = NOMINAL_CATEGORIES.get(field) or ORDINAL_OTHER_ORDERS.get(field)
    return frozenset(codes) if codes else None


@pytest.mark.parametrize("example", HAND_WRITTEN, ids=lambda example: example.id)
def test_labels_follow_the_rule(example: NlpParserEvalExample) -> None:
    labels = example.ground_truth

    assert set(labels) | example.not_scored <= set(Schema.default().all_features)
    assert not set(labels) & example.not_scored
    assert example.implied_fields <= set(labels)
    for field, value in labels.items():
        codes = _codes(field)
        assert str(value) in codes if codes else value >= 0, field

    # Values that follow from the absence of an element or from the type of home.
    if labels.get("TotalBsmtSF") == 0:
        assert labels.items() >= NO_BASEMENT.items()
    if labels.get("GarageCars") == 0:
        assert labels.items() >= NO_GARAGE.items()
    if labels.get("Fireplaces") == 0:
        assert labels["FireplaceQu"] == "NA"
    if labels.get("HouseStyle") == "1Story":
        assert (labels["1stFlrSF"], labels["2ndFlrSF"]) == (labels["GrLivArea"], 0)
    if labels.get("BldgType") == "Duplex":
        assert labels["MSSubClass"] == 90


def test_no_description_belongs_to_two_sets() -> None:
    template = load_examples(SETS / "examples.jsonl")
    descriptions = [example.description for example in (*HAND_WRITTEN, *template)]

    assert len(set(descriptions)) == len(descriptions)


def test_template_examples_expect_the_fields_of_the_template() -> None:
    for example in load_examples(SETS / "examples.jsonl"):
        assert set(example.expected()) == set(DESCRIPTION_FIELDS)
