"""Tests for ``hedonix_ml.evaluation.metrics``."""

import math

import numpy as np
import pytest
from hedonix_ml.evaluation.metrics import (
    error_breakdown,
    mae_dollars,
    median_ape,
    median_signed_error,
    r2_dollars,
    rmse_log,
)


def test_rmse_log_zero_when_perfect() -> None:
    y = np.array([100_000.0, 200_000.0, 300_000.0])
    assert rmse_log(y, y) == 0.0


def test_rmse_log_handles_negative_predictions() -> None:
    # Negative predictions should not crash log1p — they get clipped to 0.
    y_true = np.array([100_000.0])
    y_pred = np.array([-50.0])
    # Manually: clipped to 0 → log1p(0)=0; log1p(100000)≈11.51 → RMSE ≈ 11.51
    value = rmse_log(y_true, y_pred)
    assert math.isfinite(value)
    assert value > 0


def test_mae_in_dollars_matches_manual() -> None:
    y_true = np.array([100.0, 200.0, 300.0])
    y_pred = np.array([110.0, 190.0, 290.0])
    assert mae_dollars(y_true, y_pred) == 10.0


def test_r2_one_when_perfect() -> None:
    y = np.array([100.0, 200.0, 300.0])
    assert r2_dollars(y, y) == 1.0


def test_median_ape_returns_relative_error() -> None:
    y_true = np.array([100.0, 100.0, 100.0])
    y_pred = np.array([110.0, 90.0, 100.0])
    # Errors: 10%, 10%, 0% → median = 10%.
    assert math.isclose(median_ape(y_true, y_pred), 0.10, rel_tol=1e-9)


def test_median_signed_error_keeps_the_direction() -> None:
    assert median_signed_error([100.0, 200.0, 400.0], [90.0, 150.0, 420.0]) == pytest.approx(-0.1)


def test_error_breakdown_counts_close_estimates_and_cheap_homes() -> None:
    y_true = [50_000.0, 80_000.0, 200_000.0, 300_000.0]
    y_pred = [60_000.0, 84_000.0, 230_000.0, 200_000.0]

    breakdown = error_breakdown(y_true, y_pred)

    assert breakdown["share_within_10_percent"] == 1 / 4
    assert breakdown["share_within_20_percent"] == 3 / 4
    assert breakdown["low_price_sales"] == 2
    assert breakdown["low_price_median_signed_error"] == pytest.approx((0.2 + 0.05) / 2)


def test_error_breakdown_without_cheap_homes_has_no_bias_value() -> None:
    breakdown = error_breakdown([200_000.0], [210_000.0])

    assert breakdown["low_price_sales"] == 0
    assert breakdown["low_price_median_signed_error"] is None
