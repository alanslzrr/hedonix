"""Tests for the partial-input evaluation, on the fast Ridge pipeline."""

from __future__ import annotations

import pytest
from hedonix_ml import get_settings
from hedonix_ml.evaluation.partial_input import (
    ESSENTIAL_FIELDS,
    SCENARIOS,
    evaluate_partial_inputs,
    hide_fields,
)
from hedonix_ml.io import AmesHousingLoader, Schema
from hedonix_ml.models import make_ridge
from hedonix_ml.pipelines import build_pipeline
from hedonix_ml.training.splits import Split, make_split


@pytest.fixture(scope="module")
def split() -> Split:
    return make_split(AmesHousingLoader(get_settings().data_raw / "house_prices.csv").load().frame)


def test_scenarios_only_use_known_features() -> None:
    features = set(Schema.default().all_features)
    for provided in SCENARIOS.values():
        assert set(provided) <= features


def test_hide_fields_keeps_only_the_provided_ones(split: Split) -> None:
    masked = hide_fields(split.X_test.head(3), ESSENTIAL_FIELDS)

    assert masked[list(ESSENTIAL_FIELDS)].notna().all().all()
    assert masked[["KitchenQual", "1stFlrSF"]].isna().all().all()


def test_completion_reduces_the_error_of_partial_inputs(split: Split) -> None:
    result = evaluate_partial_inputs(
        split.X_train,
        split.y_train,
        split.X_test,
        split.y_test,
        pipeline_factory=lambda: build_pipeline(make_ridge(alpha=100.0)),
    )

    for scenario in result["scenarios"].values():
        assert scenario["completed"]["rmse_log"] < scenario["omitted"]["rmse_log"]
        assert abs(scenario["completed"]["median_signed_error"]) < 0.05
