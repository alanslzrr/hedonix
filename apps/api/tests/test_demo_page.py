"""The model of the browser page gives the same results as the served one."""

from __future__ import annotations

import json
import shutil
import subprocess
from typing import Any

import numpy as np
import pandas as pd
import pytest
from app.config import get_settings
from app.infra.model_loader import LoadedModel, _load_homes, load_model

SCRIPT = """
import { readFileSync } from "node:fs";
import { Model } from "./model.js";
const model = new Model(JSON.parse(readFileSync("model.json", "utf8")));
const inputs = JSON.parse(readFileSync(0, "utf8"));
console.log(JSON.stringify({
  baseline: model.baseline,
  homes: model.fields[0].values.map((_, i) => model.predictLog(model.encode(model.home(i)))),
  explained: inputs.map((input) => model.explain(input)),
}));
"""
STATED = ("GrLivArea", "OverallQual", "YearBuilt", "Neighborhood", "GarageCars", "FullBath")


@pytest.fixture(scope="module")
def served() -> LoadedModel:
    settings = get_settings()
    return load_model(
        models_dir=settings.models_dir,
        background_size=settings.shap_background_size,
        background_seed=settings.shap_background_seed,
        shap_top_k=settings.shap_top_k,
        dataset_path=settings.repo_root / "data" / "raw" / "house_prices.csv",
    )


def _inputs(homes: pd.DataFrame) -> list[dict[str, Any]]:
    """No fields, the essential ones, and a random part of the fields of several homes."""
    rng = np.random.default_rng(7)
    inputs: list[dict[str, Any]] = [{}]
    for i in rng.choice(len(homes), size=40, replace=False):
        home = {k: v for k, v in homes.iloc[i].items() if k != "Id" and pd.notna(v)}
        names = rng.choice(list(home), size=int(rng.integers(1, 40)), replace=False)
        inputs += [
            {name: home[name] for name in STATED},
            {str(name): home[str(name)] for name in names},
        ]
    return [{k: v.item() if isinstance(v, np.generic) else v for k, v in i.items()} for i in inputs]


@pytest.mark.integration
@pytest.mark.slow
@pytest.mark.skipif(shutil.which("node") is None, reason="Node is not installed")
def test_browser_model_matches_the_served_one(served: LoadedModel) -> None:
    root = get_settings().repo_root
    homes = _load_homes(root / "data" / "raw" / "house_prices.csv", schema=served.schema)
    inputs = _inputs(homes)
    output = subprocess.run(
        ["node", "--input-type=module", "-e", SCRIPT],
        cwd=root / "demo",
        input=json.dumps(inputs),
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    browser = json.loads(output)

    np.testing.assert_allclose(
        browser["homes"], served.pipeline.regressor_.predict(homes), rtol=0, atol=1e-6
    )
    for partial, ours in zip(inputs, browser["explained"], strict=True):
        row = served.complete_row(partial)
        expected = served.explain(row, top_k=len(served.explainer._feature_names))
        assert ours["price"] == pytest.approx(expected.prediction_usd, rel=5e-5)
        assert browser["baseline"] == pytest.approx(expected.baseline_usd, rel=1e-5)
        shap_values = {c["feature"]: c["value"] for c in ours["shap"]}
        for contribution in expected.top_features:
            assert shap_values.get(contribution.feature, 0) == pytest.approx(
                contribution.shap_value, abs=1e-5
            )
