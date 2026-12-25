"""Tests for ``hedonix_ml.features.completion``."""

from __future__ import annotations

import pandas as pd
import pytest
from hedonix_ml import get_settings
from hedonix_ml.features.completion import SimilarHomesCompleter
from hedonix_ml.io import AmesHousingLoader, Schema


@pytest.fixture(scope="module")
def frame() -> pd.DataFrame:
    return AmesHousingLoader(get_settings().data_raw / "house_prices.csv").load().frame


@pytest.fixture(scope="module")
def completer(frame: pd.DataFrame) -> SimilarHomesCompleter:
    return SimilarHomesCompleter(frame)


def test_provided_values_are_kept_and_every_feature_is_present(
    completer: SimilarHomesCompleter,
) -> None:
    partial = {"GrLivArea": 1800, "OverallQual": 7, "Neighborhood": "CollgCr"}

    completed = completer.complete(partial)

    assert set(completed) == set(Schema.default().all_features)
    assert {name: completed[name] for name in partial} == partial


def test_omitted_areas_are_plausible_instead_of_zero(completer: SimilarHomesCompleter) -> None:
    completed = completer.complete({"GrLivArea": 1800, "OverallQual": 7, "YearBuilt": 2000})

    floors = completed["1stFlrSF"] + completed["2ndFlrSF"]
    assert floors == pytest.approx(1800, rel=0.25)
    assert completed["KitchenQual"] in {"TA", "Gd", "Ex"}
    assert completed["Functional"] == "Typ"


def test_absent_garage_stays_absent(completer: SimilarHomesCompleter) -> None:
    completed = completer.complete({"GarageCars": 0, "GarageType": "NA", "YearBuilt": 1925})

    assert completed["GarageArea"] == 0
    assert completed["GarageQual"] == "NA"
    assert completed["GarageYrBlt"] is None


def test_empty_input_uses_the_whole_training_set(
    completer: SimilarHomesCompleter, frame: pd.DataFrame
) -> None:
    completed = completer.complete({"GrLivArea": None, "KitchenQual": " "})

    assert completed["GrLivArea"] == frame["GrLivArea"].median()
    assert completed["KitchenQual"] == frame["KitchenQual"].mode()[0]


def test_unknown_category_does_not_block_completion(completer: SimilarHomesCompleter) -> None:
    completed = completer.complete({"HouseStyle": "Castle", "GrLivArea": 1500})

    assert completed["HouseStyle"] == "Castle"
    assert completed["OverallQual"] >= 1


def test_neighbor_count_is_validated(frame: pd.DataFrame) -> None:
    with pytest.raises(ValueError, match="n_neighbors"):
        SimilarHomesCompleter(frame.head(3), n_neighbors=4)
