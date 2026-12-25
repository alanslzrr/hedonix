"""XGBoost regressor factory.

Hyperparameters live in :data:`DEFAULT_PARAMS`; :func:`make_xgboost` accepts
keyword overrides.

Origin of the values
--------------------
The tree and regularisation values are the ones published for this dataset in
the public Kaggle notebook "Stacked Regressions : Top 4% on LeaderBoard"
(https://www.kaggle.com/code/serigne/stacked-regressions-top-4-on-leaderboard).
No hyperparameter search is performed in this repository.

That notebook selected them on the full 1,460-row file, which
includes the rows that this project holds out for testing. The XGBoost
estimates may therefore be slightly optimistic; ``docs/model-card.md`` states
this next to the results.

- ``max_depth=3`` with ``n_estimators=2200`` and ``learning_rate=0.05``: many
  shallow trees, suited to about 1,500 rows.
- ``subsample=0.5213`` and ``colsample_bytree=0.4603``: row and column
  subsampling to reduce variance.
- ``min_child_weight``, ``gamma``, ``reg_alpha`` and ``reg_lambda``: split,
  L1 and L2 regularisation.

The pipeline wraps the estimator with
:class:`sklearn.compose.TransformedTargetRegressor`, so the squared
error here is squared error on ``log1p(SalePrice)``. See ADR-0007.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:  # pragma: no cover — type-only
    from xgboost import XGBRegressor

#: Defaults exposed as a constant so tests can assert on them and the
#: training entry point can pretty-print "running with defaults" runs.
DEFAULT_PARAMS: dict[str, Any] = {
    "n_estimators": 2200,
    "learning_rate": 0.05,
    "max_depth": 3,
    "min_child_weight": 1.7817,
    "subsample": 0.5213,
    "colsample_bytree": 0.4603,
    "gamma": 0.0468,
    "reg_alpha": 0.4640,
    "reg_lambda": 0.8571,
    "objective": "reg:squarederror",
    "tree_method": "hist",
    "n_jobs": -1,
    "random_state": 42,
}


def make_xgboost(**overrides: Any) -> XGBRegressor:
    """Construct an :class:`XGBRegressor` with the project defaults.

    Args:
        **overrides: Any keyword forwarded to
            :class:`xgboost.XGBRegressor`. Overrides win over the
            defaults; unspecified knobs use :data:`DEFAULT_PARAMS`.

    Returns:
        An unfitted :class:`XGBRegressor`.

    Notes:
        ``early_stopping_rounds`` is absent because it requires an
        ``eval_set`` at ``fit`` time; the number of trees is fixed.

        The ``xgboost`` import is deferred to call time so importing
        ``hedonix_ml.models`` does not require the OpenMP runtime
        (``libomp`` on macOS). Tests covering the rest of the package
        run on machines without it.
    """
    from xgboost import XGBRegressor

    params = {**DEFAULT_PARAMS, **overrides}
    return XGBRegressor(**params)
