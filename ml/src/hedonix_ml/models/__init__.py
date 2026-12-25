"""Estimator factories.

Public surface: a baseline (Ridge) and the production regressor
(XGBoost). Both are pipeline-agnostic — the training pipeline composes
them with the preprocessor and the target transform.
"""

from hedonix_ml.models.baseline import RIDGE_ALPHAS, make_ridge
from hedonix_ml.models.boosting import DEFAULT_PARAMS, make_xgboost

__all__ = ["DEFAULT_PARAMS", "RIDGE_ALPHAS", "make_ridge", "make_xgboost"]
