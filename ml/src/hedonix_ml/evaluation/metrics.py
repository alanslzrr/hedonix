"""Regression metrics used across the project.

Three metrics, each answering a different question:

- :func:`rmse_log` — the training objective. Penalises proportional error
  symmetrically across price bands. The headline number.
- :func:`mae_dollars` — average absolute error in dollars. The metric
  a non-technical user understands directly.
- :func:`r2_dollars` — variance explained on the raw target. Sanity
  check against pathological behaviour.

:func:`error_breakdown` adds the shares of close estimates and the bias on
cheap homes.

All of them operate on raw dollars (not log dollars). The pipeline
inverse-transforms its output, so the API and these metrics use the same
unit.
"""

from __future__ import annotations

from typing import Any, Final

import numpy as np
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

#: Sales below this price form the group of cheap homes in the reports.
LOW_PRICE_LIMIT: Final[float] = 100_000.0


def _coerce(values: Any) -> np.ndarray:
    arr = np.asarray(values, dtype=float)
    if arr.ndim != 1:
        arr = arr.ravel()
    return arr


def rmse_log(y_true: Any, y_pred: Any) -> float:
    """Root mean squared error on ``log1p(y)``.

    Both inputs are in raw dollars; we apply ``log1p`` here so callers
    cannot accidentally pass log-space predictions and get a misleading
    "great score".

    Args:
        y_true: Actual ``SalePrice`` in dollars (>= 0).
        y_pred: Predicted ``SalePrice`` in dollars (>= 0). Negative
            predictions are clipped to ``0`` before applying ``log1p``;
            a regressor that goes negative is suspicious but should not
            crash the metric.

    Returns:
        The non-negative RMSE in log-dollar units.
    """
    yt = _coerce(y_true)
    yp = np.maximum(_coerce(y_pred), 0.0)
    return float(np.sqrt(mean_squared_error(np.log1p(yt), np.log1p(yp))))


def mae_dollars(y_true: Any, y_pred: Any) -> float:
    """Mean absolute error in dollars."""
    return float(mean_absolute_error(_coerce(y_true), _coerce(y_pred)))


def r2_dollars(y_true: Any, y_pred: Any) -> float:
    """Coefficient of determination on raw dollars."""
    return float(r2_score(_coerce(y_true), _coerce(y_pred)))


def median_ape(y_true: Any, y_pred: Any) -> float:
    """Median absolute percentage error (robust to outliers).

    Reported alongside :func:`mae_dollars` because it is the easiest
    statistic to translate into a sentence: "half the predictions are
    within X% of the true price."
    """
    yt = _coerce(y_true)
    yp = _coerce(y_pred)
    nonzero = yt != 0
    if not nonzero.any():
        return float("nan")
    return float(np.median(np.abs((yp[nonzero] - yt[nonzero]) / yt[nonzero])))


def median_signed_error(y_true: Any, y_pred: Any) -> float:
    """Median relative error with its sign; positive values are overestimates."""
    yt = _coerce(y_true)
    return float(np.median(_coerce(y_pred) / yt - 1))


def error_breakdown(y_true: Any, y_pred: Any) -> dict[str, float | int | None]:
    """Shares of estimates close to the price, and the bias on cheap homes."""
    yt = _coerce(y_true)
    yp = _coerce(y_pred)
    relative = np.abs(yp / yt - 1)
    cheap = yt < LOW_PRICE_LIMIT
    return {
        "share_within_10_percent": float(np.mean(relative <= 0.10)),
        "share_within_20_percent": float(np.mean(relative <= 0.20)),
        "median_signed_error": median_signed_error(yt, yp),
        "low_price_limit": LOW_PRICE_LIMIT,
        "low_price_sales": int(cheap.sum()),
        "low_price_median_signed_error": (
            median_signed_error(yt[cheap], yp[cheap]) if cheap.any() else None
        ),
    }
