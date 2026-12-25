"""Write the served model as JSON for the browser page in ``demo/``.

The file holds what the API needs to answer a request: the homes that complete
the omitted fields, the fitted values of the preprocessing, the trees and the
rows of the SHAP background. Run it again after training:

    uv run python ml/scripts/export_demo_model.py
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from hedonix_ml.constants import NUMERIC_ORDINAL_FEATURES
from hedonix_ml.io import AmesHousingLoader, Schema, documented_outlier_mask
from hedonix_ml.serialization import ModelArtifact

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "demo" / "model.json"

# Defaults of ``shap_background_size`` and ``shap_background_seed`` in the API.
BACKGROUND_SIZE = 50
BACKGROUND_SEED = 42


def _number(value: Any) -> float | int | None:
    if pd.isna(value):
        return None
    number = float(value)
    return int(number) if number.is_integer() else number


def _single(value: float) -> float:
    """Shortest decimal that gives the same 32-bit number, the precision of XGBoost."""
    return float(str(np.float32(value)))


def _homes(homes: pd.DataFrame, schema: Schema) -> list[dict[str, Any]]:
    """One entry per input field, with its values in every home."""
    numeric = {*schema.numeric, *schema.temporal, *NUMERIC_ORDINAL_FEATURES}
    fields: list[dict[str, Any]] = []
    for name in schema.all_features:
        if name in numeric:
            values = pd.to_numeric(homes[name], errors="coerce")
            scale = float(np.nanstd(values.to_numpy(dtype=float))) or 1.0
            fields.append({"name": name, "scale": scale, "values": [_number(v) for v in values]})
        else:
            texts = [None if pd.isna(v) else str(v) for v in homes[name]]
            levels = sorted({t for t in texts if t is not None})
            index = {level: i for i, level in enumerate(levels)}
            codes = [None if t is None else index[t] for t in texts]
            fields.append({"name": name, "levels": levels, "values": codes})
    return fields


def _encoding(preprocess: Any) -> tuple[list[str], list[dict[str, Any]]]:
    """Names of the encoded features and, per input column, how to compute them."""
    names = list(preprocess.get_feature_names_out())
    position = {name: i for i, name in enumerate(names)}
    steps: list[dict[str, Any]] = []
    for branch, transformer, columns in preprocess.transformers_:
        if branch == "remainder":
            continue
        fitted = transformer.steps[-1][1]
        for i, column in enumerate(columns):
            if branch in {"num_skewed", "num_other", "temporal", "ord_numeric"}:
                median = float(transformer.steps[0][1].statistics_[i])
                step = {"at": position[column], "median": median, "log": branch == "num_skewed"}
            elif branch in {"ord_quality", "ord_other"}:
                step = {"at": position[column], "order": list(fitted.categories_[i])}
            else:
                rare = fitted.infrequent_categories_[i]
                rare = set() if rare is None else set(rare)
                step = {
                    "at": {
                        str(level): position[
                            f"{column}_{'infrequent_sklearn' if level in rare else level}"
                        ]
                        for level in fitted.categories_[i]
                    }
                }
            steps.append({"column": column, **step})
    return names, steps


def _trees(estimator: Any) -> tuple[float, list[list[Any]]]:
    """Base score and, per tree, its split features, limits or leaf values, and children."""
    learner = json.loads(estimator.get_booster().save_raw("json"))["learner"]
    base = float(np.ravel(json.loads(learner["learner_model_param"]["base_score"]))[0])
    trees = []
    for tree in learner["gradient_booster"]["model"]["trees"]:
        left, right = tree["left_children"], tree["right_children"]
        features = [
            -1 if child == -1 else feature
            for child, feature in zip(left, tree["split_indices"], strict=True)
        ]
        trees.append([features, [_single(v) for v in tree["split_conditions"]], left, right])
    return base, trees


def export() -> dict[str, Any]:
    """Collect the served model and the data that the API loads with it."""
    schema = Schema.default()
    frame = AmesHousingLoader(ROOT / "data" / "raw" / "house_prices.csv").load().frame
    homes = frame.loc[~documented_outlier_mask(frame)].reset_index(drop=True)
    artifact = ModelArtifact.load(ROOT / "models")
    steps = artifact.pipeline.regressor_.named_steps
    names, encoding = _encoding(steps["preprocess"])
    base, trees = _trees(steps["estimator"])
    rng = np.random.default_rng(BACKGROUND_SEED)
    frontage, prices = steps["lot_frontage"], steps["target_encode"]
    return {
        "trained_at_utc": artifact.metadata.trained_at_utc,
        "fields": _homes(homes, schema),
        "sale_prices": [int(v) for v in homes[schema.target]],
        "lot_frontage": {
            "neighborhoods": frontage.neighborhood_medians_.to_dict(),
            "otherwise": frontage.global_median_,
        },
        "neighborhood_price_log": {
            "neighborhoods": prices.mapping_.to_dict(),
            "otherwise": prices.global_value_,
        },
        "encoded": names,
        "encoding": encoding,
        "base_score": base,
        "trees": trees,
        "background": rng.choice(len(homes), size=BACKGROUND_SIZE, replace=False).tolist(),
    }


def main() -> None:
    """Write ``demo/model.json``."""
    OUTPUT.write_text(json.dumps(export(), separators=(",", ":"), allow_nan=False) + "\n")
    print(f"{OUTPUT.relative_to(ROOT)}: {OUTPUT.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
