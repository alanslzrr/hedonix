"""Training entry point: files written and consistency between them."""

from __future__ import annotations

import json
from importlib import import_module
from pathlib import Path

import pandas as pd
import pytest
from hedonix_ml import get_settings
from hedonix_ml.config import Settings
from hedonix_ml.evaluation import mae_dollars, rmse_log
from hedonix_ml.models import RIDGE_ALPHAS
from hedonix_ml.serialization import ModelArtifact
from hedonix_ml.training import train


@pytest.mark.slow
def test_train_writes_a_consistent_set_of_files(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings = Settings(mlruns_dir=tmp_path / "mlruns")
    # ``hedonix_ml.training.train`` resolves to the function; patch the module.
    module = import_module("hedonix_ml.training.train")
    monkeypatch.setattr(module, "get_settings", lambda: settings)

    result = train(output_dir=tmp_path / "models", cv_splits=2, production_model="ridge")

    artifact = ModelArtifact.load(tmp_path / "models")
    metadata = artifact.metadata
    assert metadata.dataset_path == "data/raw/house_prices.csv"
    assert str(get_settings().repo_root) not in result.metadata_path.read_text(encoding="utf-8")

    evaluation = json.loads(result.evaluation_path.read_text(encoding="utf-8"))
    assert evaluation["dataset_sha256"] == metadata.dataset_sha256
    assert evaluation["split"] == {
        "test_size": 0.2,
        "stratified_by": "SalePrice quintiles",
        "n_outliers_removed": 2,
        "n_train": 1166,
        "n_test": 292,
    }

    # The published predictions reproduce the published hold-out metrics.
    holdout = pd.read_csv(tmp_path / "models" / "holdout_predictions.csv")
    ridge = evaluation["models"]["ridge"]
    assert len(holdout) == ridge["n_test"]
    assert rmse_log(holdout["SalePrice"], holdout["ridge"]) == pytest.approx(
        ridge["test_rmse_log"], abs=1e-6
    )
    assert mae_dollars(holdout["SalePrice"], holdout["ridge"]) == pytest.approx(
        ridge["test_mae_dollars"], abs=0.01
    )

    # The served pipeline uses the regularisation chosen on the training split.
    assert ridge["extras"]["alpha"] in RIDGE_ALPHAS
    assert len(ridge["extras"]["alpha_search"]) == len(RIDGE_ALPHAS)
    served = artifact.pipeline.regressor_.named_steps["estimator"].named_steps["ridge"]
    assert served.alpha == ridge["extras"]["alpha"]
