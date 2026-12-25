"""SHAP-based per-prediction explainer."""

from hedonix_ml.explainability.shap_explainer import (
    Explanation,
    FeatureContribution,
    PipelineSHAPExplainer,
)

__all__ = ["Explanation", "FeatureContribution", "PipelineSHAPExplainer"]
