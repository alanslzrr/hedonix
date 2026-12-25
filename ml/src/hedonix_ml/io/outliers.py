"""Rows excluded from model fitting."""

from __future__ import annotations

import pandas as pd

from hedonix_ml.constants import GRLIVAREA_OUTLIER_THRESHOLD, LOW_PRICE_OUTLIER_THRESHOLD


def documented_outlier_mask(
    frame: pd.DataFrame,
    *,
    target: str = "SalePrice",
) -> pd.Series:
    """Rows flagged by De Cock as large, low-price non-market sales."""
    return (frame["GrLivArea"] > GRLIVAREA_OUTLIER_THRESHOLD) & (
        frame[target] < LOW_PRICE_OUTLIER_THRESHOLD
    )
