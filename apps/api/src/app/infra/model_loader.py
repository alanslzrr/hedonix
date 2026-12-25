"""Model artifact loader and SHAP explainer cache.

Loaded once at startup (FastAPI lifespan) and shared across requests.
Encapsulated behind :class:`LoadedModel` so the rest of the service
sees an opaque object with two methods (``predict`` / ``explain``)
instead of a sklearn pipeline + a SHAP explainer.

This is the only module that knows the artifact lives on disk. Tests
build a :class:`LoadedModel` directly with in-memory fakes.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from hedonix_ml.constants import NUMERIC_BUT_CATEGORICAL
from hedonix_ml.explainability import Explanation, PipelineSHAPExplainer
from hedonix_ml.features import SimilarHomesCompleter
from hedonix_ml.io import AmesHousingLoader, Schema, documented_outlier_mask
from hedonix_ml.serialization import ArtifactMetadata, ModelArtifact

from app.infra.logging import get_logger

_log = get_logger(__name__)


@dataclass(slots=True)
class LoadedModel:
    """A loaded artifact + a fitted SHAP explainer.

    Attributes:
        pipeline: The fitted sklearn ``TransformedTargetRegressor``.
        explainer: SHAP wrapper, ready to ``.explain(row)``.
        completer: Fills the fields a request omits from similar homes.
        metadata: Sidecar JSON metadata.
        schema: Column metadata used to build complete request rows.
    """

    pipeline: Any
    explainer: PipelineSHAPExplainer
    completer: SimilarHomesCompleter
    metadata: ArtifactMetadata
    schema: Schema

    # --- Public surface ------------------------------------------------------
    def predict_dollars(self, row: pd.DataFrame) -> float:
        """Predict the sale price in dollars for a single row."""
        if len(row) != 1:
            msg = f"predict_dollars expects a single-row DataFrame, got {len(row)}"
            raise ValueError(msg)
        return float(self.pipeline.predict(row)[0])

    def explain(self, row: pd.DataFrame, *, top_k: int | None = None) -> Explanation:
        """Compute SHAP attribution for a single-row DataFrame."""
        return self.explainer.explain(row, top_k=top_k)

    def complete_row(self, partial: dict[str, Any]) -> pd.DataFrame:
        """Turn a partial input dict into a 1-row DataFrame ready to predict.

        - Fields the caller omits are completed from the most similar homes
          of the dataset. The pipeline would otherwise read them as absent
          features and underestimate the price (ADR-0013).
        - :data:`NUMERIC_BUT_CATEGORICAL` columns (``MSSubClass``,
          ``MoSold``, ``YrSold``) are coerced to ``string`` so the one-hot
          encoder sees the category space it was fitted on, whether the
          caller sent a number or a string.

        Args:
            partial: Feature values given by the caller. Unknown keys are
                ignored.

        Returns:
            A single-row :class:`pandas.DataFrame` with the columns the
            pipeline expects, in schema order.
        """
        # The preprocessor drops the identifier, so any value works.
        row_data: dict[str, Any] = {
            self.schema.id_column: 0,
            **self.completer.complete(partial),
        }
        for column in NUMERIC_BUT_CATEGORICAL:
            if row_data[column] is not None:
                row_data[column] = str(row_data[column])
        return pd.DataFrame([row_data], dtype=object)


def load_model(
    *,
    models_dir: Path,
    background_size: int,
    background_seed: int,
    shap_top_k: int,
    dataset_path: Path,
) -> LoadedModel:
    """Load the artifact and pre-fit the SHAP explainer.

    Args:
        models_dir: Directory containing ``hedonix-pipeline.joblib`` and
            ``model_metadata.json``.
        background_size: Number of training rows sampled for the
            SHAP background. 50 is plenty for stable baselines.
        background_seed: RNG seed for the background sample.
        shap_top_k: Default top-K features to surface in explanations.
        dataset_path: Path to the raw CSV. The pipeline is already
            fitted; the rows provide the SHAP background sample and the
            similar homes that complete partial inputs.

    Returns:
        A populated :class:`LoadedModel`.
    """
    _log.info("loading_artifact", models_dir=str(models_dir))
    artifact = ModelArtifact.load(models_dir)
    _log.info(
        "artifact_loaded",
        model_name=artifact.metadata.model_name,
        trained_at=artifact.metadata.trained_at_utc,
        dataset_sha256=artifact.metadata.dataset_sha256[:16],
    )

    schema = Schema.default()
    homes = _load_homes(dataset_path, schema=schema)
    background = _sample_background(homes, n=background_size, seed=background_seed)
    _log.info("building_shap_explainer", background_rows=len(background), top_k=shap_top_k)
    explainer = PipelineSHAPExplainer(artifact.pipeline, background=background, top_k=shap_top_k)

    return LoadedModel(
        pipeline=artifact.pipeline,
        explainer=explainer,
        completer=SimilarHomesCompleter(homes, schema=schema),
        metadata=artifact.metadata,
        schema=schema,
    )


def _load_homes(dataset_path: Path, *, schema: Schema) -> pd.DataFrame:
    """Dataset rows without the target and the sales excluded from training."""
    if not dataset_path.exists():
        msg = f"Dataset not found at {dataset_path}. The API needs the raw CSV at startup."
        raise FileNotFoundError(msg)

    frame = AmesHousingLoader(dataset_path).load().frame
    kept = frame.loc[~documented_outlier_mask(frame)]
    return kept.drop(columns=[schema.target]).reset_index(drop=True)


def _sample_background(homes: pd.DataFrame, *, n: int, seed: int) -> pd.DataFrame:
    """Draw the SHAP background sample.

    SHAP TreeExplainer needs concrete rows to estimate the expected-value
    baseline. A fixed seed keeps explanations reproducible for a given
    artifact.
    """
    rng = np.random.default_rng(seed)
    indices = rng.choice(len(homes), size=min(n, len(homes)), replace=False)
    return homes.iloc[indices].reset_index(drop=True)
