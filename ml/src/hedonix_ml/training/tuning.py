"""Choice of the Ridge regularisation strength by cross-validation.

The search is an estimator: ``fit`` compares every value of the grid on the
rows it receives and fits the pipeline again with the best one. Two
properties follow from that:

- The hold-out rows never take part in the choice, because ``fit`` only
  sees the training split.
- Inside :func:`~hedonix_ml.evaluation.cross_validate_pipeline`, each fold
  repeats the search on its own training rows. The reported
  cross-validation error is that of a nested cross-validation and is not
  lowered by the choice.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from sklearn.metrics import make_scorer
from sklearn.model_selection import GridSearchCV, KFold

from hedonix_ml.evaluation.metrics import rmse_log
from hedonix_ml.models.baseline import RIDGE_ALPHAS, make_ridge
from hedonix_ml.pipelines import build_pipeline

_ALPHA_PARAMETER = "regressor__estimator__ridge__alpha"


def make_ridge_search(
    *,
    alphas: Sequence[float] = RIDGE_ALPHAS,
    n_splits: int = 5,
    random_state: int = 42,
) -> GridSearchCV:
    """Unfitted search over the complete Ridge pipeline.

    The preprocessing is part of the search, so the neighbourhood encoding of
    a validation row never contains the price of that row.
    """
    return GridSearchCV(
        build_pipeline(make_ridge(alpha=alphas[0])),
        {_ALPHA_PARAMETER: list(alphas)},
        scoring=make_scorer(rmse_log, greater_is_better=False),
        cv=KFold(n_splits=n_splits, shuffle=True, random_state=random_state),
    )


def best_alpha(search: GridSearchCV) -> float:
    """Value with the lowest mean RMSE-log of a fitted search."""
    return float(search.best_params_[_ALPHA_PARAMETER])


def alpha_table(search: GridSearchCV) -> list[dict[str, Any]]:
    """Mean and sample standard deviation of the RMSE-log for each value."""
    results = search.cv_results_
    n_splits = search.n_splits_
    # GridSearchCV reports the population deviation; the evaluation report uses the sample one.
    correction = (n_splits / (n_splits - 1)) ** 0.5
    return [
        {
            "alpha": float(alpha),
            "cv_mean_rmse_log": float(-mean),
            "cv_std_rmse_log": float(deviation * correction),
        }
        for alpha, mean, deviation in zip(
            results[f"param_{_ALPHA_PARAMETER}"],
            results["mean_test_score"],
            results["std_test_score"],
            strict=True,
        )
    ]


__all__ = ["alpha_table", "best_alpha", "make_ridge_search"]
