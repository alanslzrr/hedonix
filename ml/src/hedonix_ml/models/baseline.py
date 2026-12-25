"""Ridge regression baseline.

A regularised linear model on the same preprocessed features. It is
evaluated with the same folds and the same hold-out rows as XGBoost, so the
evaluation report shows what the more complex model adds.

The regularisation strength decides how good the baseline is: the encoded
matrix has 237 correlated columns for about 1,200 rows. It is therefore
never fixed by hand; ``hedonix_ml.training.tuning`` chooses it from
:data:`RIDGE_ALPHAS` by cross-validation inside the training rows.
"""

from __future__ import annotations

from typing import Final

from sklearn.linear_model import Ridge
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

#: Two values per decade from almost no regularisation to a strong one.
RIDGE_ALPHAS: Final[tuple[float, ...]] = (1.0, 3.0, 10.0, 30.0, 100.0, 300.0, 1000.0)


def make_ridge(*, alpha: float) -> Pipeline:
    """Build a scaled Ridge regressor.

    Ridge requires scaled inputs (XGBoost does not), so a
    :class:`StandardScaler` is paired in front. The result composes
    cleanly with the upstream :class:`ColumnTransformer`: the scaler
    receives already-encoded numeric features and treats them
    uniformly.

    Args:
        alpha: L2 regularisation strength on the standardised features.

    Returns:
        Unfitted :class:`Pipeline` of ``[StandardScaler, Ridge]``.
    """
    return Pipeline(
        steps=[
            ("scale", StandardScaler(with_mean=True, with_std=True)),
            ("ridge", Ridge(alpha=alpha)),
        ]
    )
