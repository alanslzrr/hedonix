"""Choice of the Ridge regularisation strength."""

from __future__ import annotations

import numpy as np
import pytest
from hedonix_ml import get_settings
from hedonix_ml.evaluation import cross_validate_pipeline
from hedonix_ml.io import AmesHousingLoader
from hedonix_ml.models import make_ridge
from hedonix_ml.pipelines import build_pipeline
from hedonix_ml.training import alpha_table, best_alpha, make_ridge_search
from hedonix_ml.training.splits import Split, make_split

ALPHAS = (0.1, 100.0, 100_000.0)


@pytest.fixture(scope="module")
def split() -> Split:
    return make_split(AmesHousingLoader(get_settings().data_raw / "house_prices.csv").load().frame)


def test_search_reports_every_value_and_takes_the_lowest_error(split: Split) -> None:
    search = make_ridge_search(alphas=ALPHAS, n_splits=3).fit(split.X_train, split.y_train)

    table = alpha_table(search)

    assert [row["alpha"] for row in table] == list(ALPHAS)
    assert best_alpha(search) == min(table, key=lambda row: row["cv_mean_rmse_log"])["alpha"]
    assert best_alpha(search) == 100.0


def test_table_agrees_with_the_folds_of_the_evaluation_report(split: Split) -> None:
    search = make_ridge_search(alphas=(100.0,), n_splits=3).fit(split.X_train, split.y_train)
    folds = cross_validate_pipeline(
        lambda: build_pipeline(make_ridge(alpha=100.0)), split.X_train, split.y_train, n_splits=3
    )

    errors = [fold.rmse_log for fold in folds]
    [row] = alpha_table(search)
    assert row["cv_mean_rmse_log"] == pytest.approx(np.mean(errors))
    assert row["cv_std_rmse_log"] == pytest.approx(np.std(errors, ddof=1))


@pytest.mark.parametrize(("alpha", "positive"), [(1.0, False), (300.0, True)])
def test_negative_area_coefficients_disappear_with_the_chosen_alpha(
    split: Split, alpha: float, *, positive: bool
) -> None:
    # Evidence for ADR-0006: with an alpha of 1, a larger basement lowers the estimate.
    fitted = build_pipeline(make_ridge(alpha=alpha)).fit(split.X_train, split.y_train).regressor_
    names = list(fitted[:-1].get_feature_names_out())
    coefficients = fitted[-1][-1].coef_

    signs = [coefficients[names.index(n)] > 0 for n in ("TotalBsmtSF", "QualArea", "QualTotalSF")]

    assert signs == [positive] * 3
