"""Measure the price error when only some fields are provided.

The hold-out metrics of the evaluation report use complete rows. The
application receives partial ones, so this module hides fields from the
evaluation rows and compares two ways of handling the gap:

- ``omitted``: the pipeline receives the row with empty fields.
- ``completed``: :class:`SimilarHomesCompleter` fills them first, as the API does.

Both models of the evaluation report are measured. The number of neighbours is
compared by cross-validation inside the training split; the hold-out rows are
only used for the final figures.

    uv run python -m hedonix_ml.evaluation.partial_input
"""

from __future__ import annotations

import json
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.model_selection import KFold

from hedonix_ml import get_settings
from hedonix_ml.evaluation.metrics import (
    mae_dollars,
    median_ape,
    median_signed_error,
    rmse_log,
)
from hedonix_ml.features.completion import DEFAULT_NEIGHBORS, SimilarHomesCompleter
from hedonix_ml.io import AmesHousingLoader, Schema
from hedonix_ml.pipelines import build_pipeline
from hedonix_ml.training.splits import make_split
from hedonix_ml.training.tuning import make_ridge_search

REPORT_FILENAME = "partial_input_report.json"
NEIGHBOR_CANDIDATES = (5, 15)

#: Fields stated by the template that renders the parser evaluation set.
DESCRIPTION_FIELDS = (
    "HouseStyle",
    "Neighborhood",
    "YearBuilt",
    "YearRemodAdd",
    "BedroomAbvGr",
    "FullBath",
    "HalfBath",
    "TotRmsAbvGrd",
    "GrLivArea",
    "LotArea",
    "CentralAir",
    "Fireplaces",
    "OverallQual",
    "OverallCond",
    "GarageType",
    "GarageCars",
    "GarageArea",
    "TotalBsmtSF",
    "BsmtExposure",
    "BsmtFinType1",
    "WoodDeckSF",
    "OpenPorchSF",
    "ScreenPorch",
)

#: One field per signal group of the readiness score in the web application.
ESSENTIAL_FIELDS = (
    "GrLivArea",
    "OverallQual",
    "YearBuilt",
    "Neighborhood",
    "GarageCars",
    "FullBath",
)

SCENARIOS: dict[str, tuple[str, ...]] = {
    "description": DESCRIPTION_FIELDS,
    "essential": ESSENTIAL_FIELDS,
}


def hide_fields(frame: pd.DataFrame, provided: Sequence[str]) -> pd.DataFrame:
    """Return a copy of ``frame`` where only ``provided`` features have values."""
    hidden = [name for name in Schema.default().all_features if name not in provided]
    masked = frame.astype(object)
    masked[hidden] = None
    return masked


def complete_frame(completer: SimilarHomesCompleter, frame: pd.DataFrame) -> pd.DataFrame:
    """Complete every row of ``frame``."""
    rows = [completer.complete(row) for row in frame.to_dict(orient="records")]
    return pd.DataFrame(rows, dtype=object)


def price_errors(y_true: pd.Series, y_pred: np.ndarray) -> dict[str, float]:
    """Error metrics plus the median signed error, which shows systematic bias."""
    return {
        "rmse_log": rmse_log(y_true, y_pred),
        "mae_dollars": mae_dollars(y_true, y_pred),
        "median_ape": median_ape(y_true, y_pred),
        "median_signed_error": median_signed_error(y_true, y_pred),
    }


def compare_neighbors(
    X: pd.DataFrame,
    y: pd.Series,
    *,
    pipeline_factory: Callable[[], Any] = build_pipeline,
    candidates: Sequence[int] = NEIGHBOR_CANDIDATES,
    n_splits: int = 5,
    random_state: int = 42,
) -> dict[str, dict[str, float]]:
    """Mean cross-validated RMSE-log per scenario and neighbour count."""
    errors: dict[str, dict[str, list[float]]] = {
        scenario: {str(k): [] for k in candidates} for scenario in SCENARIOS
    }
    folds = KFold(n_splits=n_splits, shuffle=True, random_state=random_state)
    for train_idx, val_idx in folds.split(X):
        pipeline = pipeline_factory()
        pipeline.fit(X.iloc[train_idx], y.iloc[train_idx])
        for k in candidates:
            completer = SimilarHomesCompleter(X.iloc[train_idx], n_neighbors=k)
            for scenario, provided in SCENARIOS.items():
                rows = complete_frame(completer, hide_fields(X.iloc[val_idx], provided))
                errors[scenario][str(k)].append(
                    rmse_log(y.iloc[val_idx], pipeline.predict(rows)),
                )
    return {
        scenario: {k: float(np.mean(values)) for k, values in by_k.items()}
        for scenario, by_k in errors.items()
    }


def evaluate_partial_inputs(
    X_train: pd.DataFrame,
    y_train: pd.Series,
    X_test: pd.DataFrame,
    y_test: pd.Series,
    *,
    pipeline_factory: Callable[[], Any] = build_pipeline,
    n_neighbors: int = DEFAULT_NEIGHBORS,
) -> dict[str, Any]:
    """Hold-out errors with complete rows and with each partial scenario."""
    pipeline = pipeline_factory()
    pipeline.fit(X_train, y_train)
    completer = SimilarHomesCompleter(X_train, n_neighbors=n_neighbors)

    scenarios: dict[str, Any] = {}
    for scenario, provided in SCENARIOS.items():
        masked = hide_fields(X_test, provided)
        scenarios[scenario] = {
            "provided_fields": list(provided),
            "omitted": price_errors(y_test, pipeline.predict(masked)),
            "completed": price_errors(y_test, pipeline.predict(complete_frame(completer, masked))),
        }
    return {
        "n_neighbors": n_neighbors,
        "n_test": len(X_test),
        "complete_rows": price_errors(y_test, pipeline.predict(X_test)),
        "scenarios": scenarios,
    }


def main() -> int:
    """Write the report next to the model artifact."""
    settings = get_settings()
    frame = AmesHousingLoader(settings.data_raw / "house_prices.csv").load().frame
    split = make_split(frame)
    report = {
        "neighbor_comparison": {
            "rows": "training split, 5-fold cross-validation",
            "metric": "rmse_log",
            "scenarios": compare_neighbors(split.X_train, split.y_train),
        },
        "holdout": {
            model_name: evaluate_partial_inputs(
                split.X_train,
                split.y_train,
                split.X_test,
                split.y_test,
                pipeline_factory=pipeline_factory,
            )
            for model_name, pipeline_factory in (
                ("ridge", make_ridge_search),
                ("xgboost", build_pipeline),
            )
        },
    }
    path: Path = settings.models_path / REPORT_FILENAME
    path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
