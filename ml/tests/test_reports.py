"""Tests for the paired cross-validation comparison."""

from __future__ import annotations

import numpy as np
import pytest
from hedonix_ml.evaluation import EvaluationReport, FoldResult, compare_cross_validation


def _report(name: str, fold_errors: list[float]) -> EvaluationReport:
    errors = np.array(fold_errors)
    return EvaluationReport(
        model_name=name,
        cv_fold_results=[
            FoldResult(fold=i, rmse_log=e, mae_dollars=1.0, r2_dollars=0.9, median_ape=0.05)
            for i, e in enumerate(fold_errors)
        ],
        cv_mean_rmse_log=float(errors.mean()),
        cv_std_rmse_log=float(errors.std(ddof=1)),
        cv_mean_mae=1.0,
        cv_mean_r2=0.9,
        test_rmse_log=0.12,
        test_mae_dollars=1.0,
        test_r2_dollars=0.9,
        test_median_ape=0.05,
        test_breakdown={},
        n_train=100,
        n_test=20,
    )


def test_small_difference_is_reported_as_within_fold_deviation() -> None:
    comparison = compare_cross_validation(
        _report("ridge", [0.110, 0.120, 0.130]),
        _report("xgboost", [0.108, 0.121, 0.125]),
    )

    assert comparison.fold_differences == pytest.approx([-0.002, 0.001, -0.005])
    assert comparison.mean_difference == pytest.approx(-0.002)
    assert comparison.folds_won == 2
    assert comparison.within_fold_deviation


def test_large_difference_is_not_within_fold_deviation() -> None:
    comparison = compare_cross_validation(
        _report("ridge", [0.200, 0.201, 0.202]),
        _report("xgboost", [0.110, 0.111, 0.112]),
    )

    assert comparison.folds_won == 3
    assert not comparison.within_fold_deviation


def test_reports_with_different_folds_are_rejected() -> None:
    with pytest.raises(ValueError, match="same number of folds"):
        compare_cross_validation(_report("ridge", [0.1, 0.2]), _report("xgboost", [0.1, 0.2, 0.3]))
