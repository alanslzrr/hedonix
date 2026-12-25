"""Domain entities for the prediction workflow.

Pure dataclasses with no FastAPI / sklearn imports. The HTTP DTOs in
:mod:`app.api.dtos` translate to/from these.

Keeping the workflow on these dataclasses lets a consumer other than the
HTTP API, such as a command-line tool or a batch job, reuse
:mod:`app.services` without the request models.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class FeatureContribution:
    """One feature's contribution to a single prediction (mirrors SHAP)."""

    feature: str
    shap_value: float
    contribution_usd: float
    direction: str  # "up" | "down"


@dataclass(frozen=True, slots=True)
class Prediction:
    """The result of explaining a single house."""

    value_usd: float
    baseline_usd: float
    top_features: tuple[FeatureContribution, ...]
    natural_language: str
    model_name: str
    model_version: str
    trained_at_utc: str
    n_provided_fields: int
    n_completed_fields: int
