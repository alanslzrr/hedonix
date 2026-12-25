"""Orchestration for turning user features into a domain prediction.

This is the only place that "knows the recipe":

  partial → complete row → predict + explain → bundle into Prediction

The router is thin (deserialise, call the service, serialise). The
infra layer is opaque (loads the model). Swapping the explainer for a
different attribution method, adding caching, or wiring an A/B router
all happen here without touching either side.
"""

from __future__ import annotations

from typing import Any

import hedonix_ml
from hedonix_ml.features.completion import is_provided

from app.domain.prediction import FeatureContribution, Prediction
from app.infra.logging import get_logger
from app.infra.model_loader import LoadedModel

_log = get_logger(__name__)


class PredictionService:
    """Compose the loaded model into the domain workflow."""

    def __init__(self, model: LoadedModel) -> None:
        self._model = model

    def predict(
        self,
        partial: dict[str, Any],
        *,
        top_k: int | None = None,
    ) -> Prediction:
        """Run a single-row prediction with SHAP explanation.

        Args:
            partial: Features given by the caller. Omitted ones are
                completed by :meth:`LoadedModel.complete_row`.
            top_k: Override the default number of top SHAP features
                returned. ``None`` uses the explainer's default.

        Returns:
            A populated :class:`Prediction`.
        """
        row = self._model.complete_row(partial)
        features = self._model.schema.all_features
        n_provided = sum(is_provided(partial.get(name)) for name in features)
        explanation = self._model.explain(row, top_k=top_k)

        _log.info(
            "prediction_made",
            prediction_usd=round(explanation.prediction_usd, 2),
            top_feature=(explanation.top_features[0].feature if explanation.top_features else None),
            n_provided_fields=n_provided,
        )

        return Prediction(
            value_usd=explanation.prediction_usd,
            baseline_usd=explanation.baseline_usd,
            top_features=tuple(
                FeatureContribution(
                    feature=c.feature,
                    shap_value=c.shap_value,
                    contribution_usd=c.contribution_usd,
                    direction=c.direction,
                )
                for c in explanation.top_features
            ),
            natural_language=explanation.natural_language,
            model_name=self._model.metadata.model_name,
            model_version=hedonix_ml.__version__,
            trained_at_utc=self._model.metadata.trained_at_utc,
            n_provided_fields=n_provided,
            n_completed_fields=len(features) - n_provided,
        )
