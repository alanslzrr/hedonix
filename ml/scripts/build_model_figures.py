"""Draw the evaluation figures shown in the README and the model card.

Every figure uses the hold-out rows or the cross-validation folds. The deployed
artifact is fitted on all rows, so it is not used here: XGBoost is fitted again
on the training split, and the script stops if its predictions differ from
``models/holdout_predictions.csv``.

    uv run python ml/scripts/build_model_figures.py
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib as mpl
import numpy as np
import pandas as pd

mpl.use("Agg")

import matplotlib.pyplot as plt
from hedonix_ml import get_settings
from hedonix_ml.explainability import PipelineSHAPExplainer
from hedonix_ml.io import AmesHousingLoader
from hedonix_ml.pipelines import build_pipeline
from hedonix_ml.training.splits import make_split
from matplotlib.axes import Axes
from matplotlib.colors import LinearSegmentedColormap
from matplotlib.figure import Figure
from matplotlib.ticker import FuncFormatter, PercentFormatter

OUTPUT_DIR = Path(__file__).resolve().parents[2] / "docs" / "images" / "model"

INK = "#191919"
MUTED = "#666666"
GRID = "#e4e4e4"
MODELS = {"ridge": ("Ridge", "#f47230"), "xgboost": ("XGBoost", "#257de0")}
VALUE_SCALE = LinearSegmentedColormap.from_list("value", ["#9dc8f7", "#257de0", "#0e3d7e"])

N_BACKGROUND = 100
N_SHAP_FEATURES = 12
FEATURE_LABELS = {
    "QualArea": "Overall quality × living area",  # noqa: RUF001
    "QualTotalSF": "Overall quality × total area",  # noqa: RUF001
    "NeighborhoodPriceLog": "Neighborhood median price",
    "TotalSF": "Total area",
    "OverallQual": "Overall quality",
    "OverallCond": "Overall condition",
    "TotalBathrooms": "Total bathrooms",
    "RemodAge": "Years since remodel",
    "HouseAge": "House age",
    "YearBuilt": "Year built",
    "YearRemodAdd": "Year remodeled",
    "GrLivArea": "Living area",
    "AllFloorsSF": "Area of all floors",
    "TotalBsmtSF": "Basement area",
    "BsmtFinSF1": "Finished basement area",
    "BsmtUnfSF": "Unfinished basement area",
    "LotArea": "Lot area",
    "GarageArea": "Garage area",
    "GarageCars": "Garage capacity",
    "GarageAge": "Garage age",
    "GarageFinish": "Garage finish",
    "Fireplaces": "Fireplaces",
    "KitchenQual": "Kitchen quality",
    "ExterQual": "Exterior quality",
    "BsmtQual": "Basement height",
    "1stFlrSF": "First-floor area",
    "2ndFlrSF": "Second-floor area",
    "CentralAir_Y": "Central air",
}


def _style() -> None:
    plt.rcParams.update(
        {
            "font.size": 10,
            "text.color": INK,
            "axes.labelcolor": MUTED,
            "axes.titlesize": 11,
            "axes.titleweight": "bold",
            "axes.titlelocation": "left",
            "axes.edgecolor": GRID,
            "axes.spines.top": False,
            "axes.spines.right": False,
            "axes.grid": True,
            "axes.axisbelow": True,
            "grid.color": GRID,
            "grid.linewidth": 0.8,
            "xtick.color": MUTED,
            "ytick.color": MUTED,
            "xtick.major.size": 0,
            "ytick.major.size": 0,
        }
    )


def _thousands(value: float, _position: int) -> str:
    return f"${value / 1000:,.0f}K" if value else "$0"


def _heading(figure: Figure, title: str, subtitle: str) -> None:
    height = figure.get_size_inches()[1]
    figure.text(0.012, 1 - 0.10 / height, title, va="top", fontsize=13, fontweight="bold")
    figure.text(0.012, 1 - 0.37 / height, subtitle, va="top", color=MUTED)


def _save(figure: Figure, name: str) -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    path = OUTPUT_DIR / name
    # A fixed Software entry keeps the file identical between runs.
    figure.savefig(path, dpi=200, facecolor="white", metadata={"Software": None})
    plt.close(figure)
    print(f"{path.name}: {path.stat().st_size / 1024:.0f} KB")


def _points(axes: Axes, x: pd.Series, y: pd.Series, color: str) -> None:
    axes.scatter(x, y, s=26, color=color, alpha=0.75, edgecolors="white", linewidths=0.6)


def draw_folds(report: dict[str, Any]) -> None:
    """RMSE-log of both models in each cross-validation fold."""
    figure, axes = plt.subplots(figsize=(9, 3.9))
    figure.subplots_adjust(left=0.09, right=0.98, top=0.79, bottom=0.12)
    errors = {
        name: [fold["rmse_log"] for fold in report["models"][name]["cv_fold_results"]]
        for name in MODELS
    }
    folds = np.arange(len(errors["ridge"]))
    axes.hlines(folds, *(np.array([errors["ridge"], errors["xgboost"]])), color=GRID, linewidth=2)
    for name, (label, color) in MODELS.items():
        result = report["models"][name]
        axes.scatter(
            errors[name],
            folds,
            s=80,
            color=color,
            edgecolors="white",
            linewidths=1.5,
            zorder=3,
            label=(
                f"{label} (mean {result['cv_mean_rmse_log']:.4f}, "
                f"SD {result['cv_std_rmse_log']:.4f})"
            ),
        )
    axes.set_yticks(folds, [f"Fold {fold + 1}" for fold in folds])
    axes.invert_yaxis()
    axes.grid(axis="y", visible=False)
    axes.set_xlabel("RMSE of log price (lower is better)")
    figure.legend(loc="upper right", ncols=2, frameon=False, bbox_to_anchor=(0.99, 0.87))
    comparison = report["cv_comparison"]
    _heading(
        figure,
        "Cross-validation error by fold",
        f"XGBoost is lower in {comparison['folds_won']} of {len(folds)} folds",
    )
    _save(figure, "cross-validation-folds.png")


def draw_predicted_vs_actual(holdout: pd.DataFrame, report: dict[str, Any]) -> None:
    """Predicted against actual price on the hold-out rows."""
    figure, panels = plt.subplots(1, 2, figsize=(9, 5.1), sharex=True, sharey=True)
    figure.subplots_adjust(left=0.09, right=0.98, top=0.79, bottom=0.11, wspace=0.08)
    limit = holdout[["SalePrice", *MODELS]].to_numpy().max() * 1.04
    for axes, (name, (label, color)) in zip(panels, MODELS.items(), strict=True):
        axes.plot([0, limit], [0, limit], color=MUTED, linewidth=1.2, linestyle=(0, (5, 3)))
        _points(axes, holdout["SalePrice"], holdout[name], color)
        result = report["models"][name]
        axes.set_title(
            f"{label}: R² {result['test_r2_dollars']:.3f}, MAE ${result['test_mae_dollars']:,.0f}"
        )
        axes.set(xlim=(0, limit), ylim=(0, limit), aspect="equal", xlabel="Actual price")
        axes.xaxis.set_major_formatter(FuncFormatter(_thousands))
        axes.yaxis.set_major_formatter(FuncFormatter(_thousands))
    panels[0].set_ylabel("Predicted price")
    _heading(
        figure,
        "Predicted and actual price",
        f"{len(holdout)} hold-out sales; the dashed line is a perfect prediction",
    )
    _save(figure, "predicted-vs-actual.png")


def draw_residuals(holdout: pd.DataFrame, report: dict[str, Any]) -> None:
    """Relative error against actual price on the hold-out rows."""
    figure, panels = plt.subplots(1, 2, figsize=(9, 4.3), sharex=True, sharey=True)
    figure.subplots_adjust(left=0.09, right=0.98, top=0.76, bottom=0.13, wspace=0.08)
    for axes, (name, (label, color)) in zip(panels, MODELS.items(), strict=True):
        error = holdout[name] / holdout["SalePrice"] - 1
        axes.axhline(0, color=MUTED, linewidth=1.2, linestyle=(0, (5, 3)))
        _points(axes, holdout["SalePrice"], error, color)
        within = (error.abs() <= 0.10).mean()
        axes.set_title(f"{label}: {within:.0%} of sales within 10%")
        axes.set_xlabel("Actual price")
        axes.xaxis.set_major_formatter(FuncFormatter(_thousands))
        axes.yaxis.set_major_formatter(PercentFormatter(xmax=1))
    panels[0].set_ylabel("Error relative to actual price")
    _heading(
        figure,
        "Relative error by price",
        "Hold-out sales; points above the line are overestimated",
    )
    _save(figure, "residuals.png")


def _swarm_offsets(values: np.ndarray, *, bins: int = 90, height: float = 0.38) -> np.ndarray:
    """Vertical offsets that spread points in proportion to their local density."""
    edges = np.linspace(values.min(), values.max() + 1e-9, bins + 1)
    bin_of = np.digitize(values, edges)
    offsets = np.zeros(len(values))
    largest = np.bincount(bin_of).max()
    for index in np.unique(bin_of):
        members = np.flatnonzero(bin_of == index)
        ranks = np.arange(len(members)) - (len(members) - 1) / 2
        offsets[members] = ranks / largest * 2 * height
    return offsets


def draw_shap_summary(encoded: pd.DataFrame, shap_values: pd.DataFrame) -> None:
    """SHAP values of the features with the largest mean absolute effect."""
    top = shap_values.abs().mean().sort_values(ascending=False).index[:N_SHAP_FEATURES]
    figure, axes = plt.subplots(figsize=(9, 5.6))
    figure.subplots_adjust(left=0.26, right=0.93, top=0.86, bottom=0.1)
    axes.axvline(0, color=MUTED, linewidth=1.2)
    for row, feature in enumerate(top):
        effect = shap_values[feature].to_numpy()
        rank = encoded[feature].astype(float).rank(pct=True).to_numpy()
        axes.scatter(
            effect,
            row + _swarm_offsets(effect),
            c=rank,
            cmap=VALUE_SCALE,
            vmin=0,
            vmax=1,
            s=11,
            linewidths=0,
        )
    axes.set_yticks(range(len(top)), [FEATURE_LABELS.get(name, name) for name in top], color=INK)
    axes.invert_yaxis()
    axes.grid(axis="y", visible=False)
    axes.set_xlabel("Effect on log price (0.1 is about 10%)")
    scale = figure.colorbar(
        plt.cm.ScalarMappable(cmap=VALUE_SCALE), ax=axes, fraction=0.02, pad=0.02
    )
    scale.set_ticks([0, 1], labels=["Low", "High"])
    scale.set_label("Feature value", labelpad=-14)
    scale.outline.set_visible(False)
    _heading(
        figure,
        "What moves the estimate",
        f"SHAP values of XGBoost for {len(shap_values)} hold-out sales, "
        f"{N_SHAP_FEATURES} most influential features",
    )
    _save(figure, "shap-summary.png")


def main() -> None:
    """Check the stored predictions and draw every figure."""
    settings = get_settings()
    report = json.loads((settings.models_path / "evaluation_report.json").read_text("utf-8"))
    holdout = pd.read_csv(settings.models_path / "holdout_predictions.csv")

    split = make_split(AmesHousingLoader(settings.data_raw / "house_prices.csv").load().frame)
    pipeline = build_pipeline()
    pipeline.fit(split.X_train, split.y_train)
    stored = holdout.set_index("Id")["xgboost"].loc[split.X_test["Id"]]
    if not np.allclose(pipeline.predict(split.X_test), stored, atol=0.01):
        msg = "holdout_predictions.csv does not match the current code; run the training again"
        raise RuntimeError(msg)

    background = split.X_train.sample(N_BACKGROUND, random_state=settings.random_seed)
    explainer = PipelineSHAPExplainer(pipeline, background)
    encoded, shap_values = explainer.encoded_shap_values(split.X_test)

    _style()
    draw_folds(report)
    draw_predicted_vs_actual(holdout, report)
    draw_residuals(holdout, report)
    draw_shap_summary(encoded, shap_values)


if __name__ == "__main__":
    main()
