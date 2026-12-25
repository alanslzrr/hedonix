"""End-to-end training entry point.

Loads the data, splits it, evaluates a Ridge baseline and XGBoost with the
same folds and the same hold-out rows, logs both runs to MLflow, and fits
the artifact that the API serves. Four files are written:

- ``hedonix-pipeline.joblib``: the served pipeline, fitted on every cleaned row.
- ``model_metadata.json``: provenance and headline metrics.
- ``evaluation_report.json``: fold-level and hold-out metrics for both models,
  and the search for the regularisation strength of Ridge.
- ``holdout_predictions.csv``: hold-out predictions behind those metrics.

The metrics come from pipelines fitted on the training split only, never
from the served pipeline. Runnable from the CLI:

    uv run python -m hedonix_ml.training

and importable from tests / notebooks via :func:`train`.
"""

from __future__ import annotations

import argparse
import json
import logging
import sys
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import mlflow
import numpy as np
import pandas as pd
from sklearn.model_selection import GridSearchCV

from hedonix_ml import get_settings
from hedonix_ml.evaluation import (
    CvComparison,
    EvaluationReport,
    build_evaluation_report,
    compare_cross_validation,
)
from hedonix_ml.io import AmesHousingLoader, Schema
from hedonix_ml.models import make_ridge
from hedonix_ml.pipelines import build_pipeline
from hedonix_ml.serialization import (
    EVALUATION_FILENAME,
    HOLDOUT_FILENAME,
    ModelArtifact,
    build_metadata,
)
from hedonix_ml.training.splits import Split, documented_outlier_mask, make_split
from hedonix_ml.training.tuning import alpha_table, best_alpha, make_ridge_search

_LOG = logging.getLogger("hedonix_ml.train")


@dataclass(frozen=True, slots=True)
class TrainingResult:
    """Return value of :func:`train`."""

    baseline_report: EvaluationReport
    production_report: EvaluationReport
    artifact_path: Path
    metadata_path: Path
    evaluation_path: Path
    comparison: CvComparison | None


def train(
    *,
    csv_path: Path | None = None,
    output_dir: Path | None = None,
    random_state: int = 42,
    test_size: float = 0.2,
    cv_splits: int = 5,
    experiment_name: str = "hedonix-xgboost-baseline",
    skip_baseline: bool = False,
    production_model: str = "xgboost",
) -> TrainingResult:
    """Train, evaluate, and persist the production pipeline.

    Args:
        csv_path: Path to the raw CSV. Defaults to
            ``settings.data_raw / "house_prices.csv"``.
        output_dir: Where to write the joblib + metadata pair.
            Defaults to ``settings.models_path``.
        random_state: Seed for splits and estimators.
        test_size: Held-out fraction.
        cv_splits: K for KFold.
        experiment_name: MLflow experiment name.
        skip_baseline: When ``True``, skip the Ridge baseline (faster
            iteration, but the evaluation report then has no reference).
        production_model: ``"xgboost"`` (default) or ``"ridge"``. The
            second is the fallback when XGBoost is unavailable (missing
            ``libomp`` on macOS) but the rest of the pipeline still
            needs end-to-end validation.

    Returns:
        A :class:`TrainingResult` with the two reports and the paths
        of the persisted artifact.
    """
    _configure_logging()
    settings = get_settings()
    csv_path = csv_path or (settings.data_raw / "house_prices.csv")
    output_dir = output_dir or settings.models_path

    _LOG.info("loading data from %s", csv_path)
    loader = AmesHousingLoader(csv_path)
    frame = loader.load().frame
    schema = Schema.default()
    schema.assert_covers(list(frame.columns))

    split = make_split(frame, test_size=test_size, random_state=random_state)
    _LOG.info(
        "split: train=%d test=%d outliers_removed=%d",
        len(split.X_train),
        len(split.X_test),
        split.n_outliers_removed,
    )

    settings.mlruns_path.mkdir(parents=True, exist_ok=True)
    mlflow.set_tracking_uri(f"sqlite:///{settings.mlruns_path / 'mlflow.db'}")
    mlflow.set_experiment(experiment_name)

    def ridge_search() -> GridSearchCV:
        return make_ridge_search(n_splits=cv_splits, random_state=random_state)

    reports: list[EvaluationReport] = []
    holdout = pd.DataFrame({"Id": split.X_test["Id"], "SalePrice": split.y_test})
    baseline_report: EvaluationReport | None = None
    # When the production model is also Ridge, the baseline is identical
    # to it — running both wastes time without gaining a sanity floor.
    if not skip_baseline and production_model != "ridge":
        baseline_report, holdout["ridge"], _ = _train_and_evaluate(
            model_name="ridge",
            pipeline_factory=ridge_search,
            split=split,
            cv_splits=cv_splits,
            random_state=random_state,
        )
        reports.append(baseline_report)

    if production_model not in {"xgboost", "ridge"}:
        msg = f"unknown production_model={production_model!r}; expected 'xgboost' or 'ridge'"
        raise ValueError(msg)

    production_report, holdout[production_model], evaluated = _train_and_evaluate(
        model_name=production_model,
        pipeline_factory=ridge_search if production_model == "ridge" else build_pipeline,
        split=split,
        cv_splits=cv_splits,
        random_state=random_state,
    )

    reports.append(production_report)

    comparison: CvComparison | None = None
    if baseline_report is not None:
        comparison = compare_cross_validation(baseline_report, production_report)
        _LOG.log(
            logging.WARNING if comparison.mean_difference > 0 else logging.INFO,
            "CV RMSE-log, %s minus %s: %+.4f (lower in %d of %d folds%s)",
            comparison.candidate,
            comparison.baseline,
            comparison.mean_difference,
            comparison.folds_won,
            cv_splits,
            "; within the fold deviation" if comparison.within_fold_deviation else "",
        )

    # Persist the production artifact. Evaluation uses a hold-out split, but
    # the deployable model should learn from every cleaned training row.
    clean_mask = ~documented_outlier_mask(frame)
    clean_frame = frame.loc[clean_mask].reset_index(drop=True)
    final_features = clean_frame.drop(columns=[schema.target])
    final_y = clean_frame[schema.target]
    # The served Ridge keeps the strength chosen on the training split.
    final_pipeline = (
        build_pipeline(make_ridge(alpha=best_alpha(evaluated)))
        if production_model == "ridge"
        else build_pipeline()
    )
    final_pipeline.fit(final_features, final_y)
    # ``TransformedTargetRegressor`` clones the user-passed regressor at
    # fit time and stores the fitted version under ``regressor_``. The
    # unsuffixed ``regressor`` attribute is still the unfitted prototype.
    fitted_inner = final_pipeline.regressor_
    feature_names = fitted_inner.named_steps["preprocess"].get_feature_names_out().tolist()
    metadata = build_metadata(
        model_name=production_model,
        dataset_path=csv_path,
        schema_columns=list(schema.expected_columns),
        feature_names_after_preprocess=feature_names,
        report=production_report,
        random_seed=random_state,
        extras={
            "baseline_cv_rmse_log": (baseline_report.cv_mean_rmse_log if baseline_report else None),
            "n_outliers_removed": split.n_outliers_removed,
            "artifact_training_rows": len(final_features),
        },
    )
    artifact = ModelArtifact(pipeline=final_pipeline, metadata=metadata)
    artifact_path, metadata_path = artifact.save(output_dir)
    _LOG.info("artifact written to %s", artifact_path)

    evaluation_path = output_dir / EVALUATION_FILENAME
    evaluation = {
        "dataset_sha256": metadata.dataset_sha256,
        "random_seed": random_state,
        "split": {
            "test_size": test_size,
            "stratified_by": "SalePrice quintiles",
            "n_outliers_removed": split.n_outliers_removed,
            "n_train": len(split.X_train),
            "n_test": len(split.X_test),
        },
        "cross_validation": {"folds": cv_splits, "shuffle": True, "rows": len(split.X_train)},
        "models": {report.model_name: report.to_dict() for report in reports},
        "cv_comparison": comparison.to_dict() if comparison else None,
    }
    evaluation_path.write_text(json.dumps(evaluation, indent=2) + "\n", encoding="utf-8")
    holdout.sort_values("Id").round(2).to_csv(output_dir / HOLDOUT_FILENAME, index=False)

    if baseline_report is None:
        baseline_report = production_report  # surface something in the result

    return TrainingResult(
        baseline_report=baseline_report,
        production_report=production_report,
        artifact_path=artifact_path,
        metadata_path=metadata_path,
        evaluation_path=evaluation_path,
        comparison=comparison,
    )


# -----------------------------------------------------------------------------
# Internals
# -----------------------------------------------------------------------------
def _train_and_evaluate(
    *,
    model_name: str,
    pipeline_factory: Callable[[], Any],
    split: Split,
    cv_splits: int,
    random_state: int,
) -> tuple[EvaluationReport, np.ndarray, Any]:
    """Evaluate one model.

    Returns:
        The report, the hold-out predictions and the estimator fitted on the
        training split.
    """
    _LOG.info("training %s", model_name)
    with mlflow.start_run(run_name=model_name):
        mlflow.log_params(
            {
                "model_name": model_name,
                "n_train": len(split.X_train),
                "n_test": len(split.X_test),
                "cv_splits": cv_splits,
                "random_state": random_state,
            }
        )

        fitted = pipeline_factory()
        fitted.fit(split.X_train, split.y_train)

        extras: dict[str, Any] = {}
        if isinstance(fitted, GridSearchCV):
            extras = {"alpha": best_alpha(fitted), "alpha_search": alpha_table(fitted)}
            mlflow.log_param("alpha", extras["alpha"])
            _LOG.info("%s: alpha=%g chosen by cross-validation", model_name, extras["alpha"])

        report = build_evaluation_report(
            model_name=model_name,
            pipeline_factory=pipeline_factory,
            fitted_pipeline=fitted,
            X_train=split.X_train,
            y_train=split.y_train,
            X_test=split.X_test,
            y_test=split.y_test,
            n_splits=cv_splits,
            random_state=random_state,
            extras=extras,
        )
        mlflow.log_metrics(
            {
                "cv_mean_rmse_log": report.cv_mean_rmse_log,
                "cv_std_rmse_log": report.cv_std_rmse_log,
                "cv_mean_mae_dollars": report.cv_mean_mae,
                "test_rmse_log": report.test_rmse_log,
                "test_mae_dollars": report.test_mae_dollars,
                "test_r2_dollars": report.test_r2_dollars,
                "test_median_ape": report.test_median_ape,
            }
        )

        _LOG.info(
            "%s — CV RMSE-log %.4f ± %.4f  |  test RMSE-log %.4f  MAE $%.0f  R² %.3f  med-APE %.3f",
            model_name,
            report.cv_mean_rmse_log,
            report.cv_std_rmse_log,
            report.test_rmse_log,
            report.test_mae_dollars,
            report.test_r2_dollars,
            report.test_median_ape,
        )
    return report, np.asarray(fitted.predict(split.X_test), dtype=float), fitted


def _configure_logging() -> None:
    logging.basicConfig(
        level=logging.INFO,
        format="[%(asctime)s] %(levelname)s %(name)s — %(message)s",
        datefmt="%H:%M:%S",
        stream=sys.stdout,
    )


# -----------------------------------------------------------------------------
# CLI
# -----------------------------------------------------------------------------
def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m hedonix_ml.training",
        description=(
            "Train and evaluate the Ames Housing pipeline. Produces a "
            "joblib artifact + sidecar JSON in --output-dir."
        ),
    )
    parser.add_argument("--csv-path", type=Path, default=None)
    parser.add_argument("--output-dir", type=Path, default=None)
    parser.add_argument("--random-state", type=int, default=42)
    parser.add_argument("--test-size", type=float, default=0.2)
    parser.add_argument("--cv-splits", type=int, default=5)
    parser.add_argument("--experiment-name", type=str, default="hedonix-xgboost-baseline")
    parser.add_argument(
        "--skip-baseline",
        action="store_true",
        help="Skip the Ridge baseline (no reference in the evaluation report).",
    )
    parser.add_argument(
        "--model",
        choices=["xgboost", "ridge"],
        default="xgboost",
        dest="production_model",
        help=(
            "Production model. Use 'ridge' on macOS without libomp; "
            "switch to 'xgboost' once `brew install libomp` is run."
        ),
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    args = _build_parser().parse_args(argv)
    result = train(
        csv_path=args.csv_path,
        output_dir=args.output_dir,
        random_state=args.random_state,
        test_size=args.test_size,
        cv_splits=args.cv_splits,
        experiment_name=args.experiment_name,
        skip_baseline=args.skip_baseline,
        production_model=args.production_model,
    )
    summary = {
        "artifact_path": str(result.artifact_path),
        "metadata_path": str(result.metadata_path),
        "evaluation_path": str(result.evaluation_path),
        "baseline_cv_rmse_log": result.baseline_report.cv_mean_rmse_log,
        "production_cv_rmse_log": result.production_report.cv_mean_rmse_log,
        "production_test_rmse_log": result.production_report.test_rmse_log,
        "production_test_mae_dollars": result.production_report.test_mae_dollars,
    }
    print(json.dumps(summary, indent=2))
    return 0
