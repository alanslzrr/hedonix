"""Predict endpoint behaviour.

Uses the stub LoadedModel so these run in milliseconds and do not
touch the real artifact. The end-to-end happy path against the real
model lives in ``test_predict_e2e.py`` and is marked ``slow``.
"""

from __future__ import annotations

import pytest
from app.api.dtos import HousePredictionRequest
from fastapi.testclient import TestClient
from hedonix_ml import get_settings
from hedonix_ml.io import AmesHousingLoader, Schema


def test_predict_happy_path_minimal_payload(stub_client: TestClient) -> None:
    response = stub_client.post(
        "/v1/predict",
        json={"OverallQual": 7, "GrLivArea": 1800, "GarageCars": 2},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["prediction"]["currency"] == "USD"
    assert body["prediction"]["value_usd"] == 200_000.0  # stub fixed value
    assert body["explanation"]["baseline_usd"] == 180_000.0
    # Top features come from the stub.
    assert len(body["explanation"]["top_features"]) == 2
    assert body["model"]["name"] == "stub"
    assert body["input"] == {"provided_fields": 3, "completed_fields": 76}


def test_predict_accepts_canonical_column_names_with_digits(
    stub_client: TestClient,
) -> None:
    """`1stFlrSF`, `2ndFlrSF`, `3SsnPorch` must validate via aliases."""
    response = stub_client.post(
        "/v1/predict",
        json={"1stFlrSF": 1000, "2ndFlrSF": 800, "3SsnPorch": 0},
    )
    assert response.status_code == 200, response.text


def test_predict_rejects_quality_outside_scale(stub_client: TestClient) -> None:
    response = stub_client.post(
        "/v1/predict",
        json={"OverallQual": 7, "KitchenQual": "Pristine"},
    )
    assert response.status_code == 422
    body = response.json()
    assert "KitchenQual" in str(body)


def test_predict_rejects_negative_area(stub_client: TestClient) -> None:
    response = stub_client.post(
        "/v1/predict",
        json={"GrLivArea": -100},
    )
    assert response.status_code == 422


def test_predict_rejects_year_out_of_range(stub_client: TestClient) -> None:
    response = stub_client.post(
        "/v1/predict",
        json={"YearBuilt": 1500},
    )
    assert response.status_code == 422


def test_predict_rejects_unknown_field_names(stub_client: TestClient) -> None:
    """An ignored field would return an estimate that does not use it."""
    response = stub_client.post(
        "/v1/predict",
        json={"OverallQual": 7, "MysteryAttribute": "purple"},
    )
    assert response.status_code == 422
    [error] = response.json()["detail"]
    assert error["loc"] == ["body", "MysteryAttribute"]


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("Neighborhood", "Mars"),
        ("Neighborhood", "North Ames"),
        ("LotShape", "Round"),
        ("MSSubClass", 61),
        ("YrSold", "2030"),
    ],
)
def test_predict_rejects_invalid_category_codes(
    stub_client: TestClient, field: str, value: str | int
) -> None:
    response = stub_client.post("/v1/predict", json={"GrLivArea": 1500, field: value})

    assert response.status_code == 422
    [error] = response.json()["detail"]
    assert error["loc"] == ["body", field]


@pytest.mark.parametrize("value", [60, "60"])
def test_predict_accepts_numeric_codes_as_number_or_text(
    stub_client: TestClient, value: str | int
) -> None:
    response = stub_client.post("/v1/predict", json={"MSSubClass": value, "Neighborhood": "NAmes"})

    assert response.status_code == 200, response.text
    assert response.json()["input"]["provided_fields"] == 2


def test_every_dataset_row_is_a_valid_request() -> None:
    frame = AmesHousingLoader(get_settings().data_raw / "house_prices.csv").load().frame
    features = frame[list(Schema.default().all_features)].astype(object)

    for row in features.where(features.notna(), None).to_dict(orient="records"):
        HousePredictionRequest(**row)


def test_predict_accepts_empty_payload(stub_client: TestClient) -> None:
    """Every field is optional; omitted ones are completed from similar homes."""
    response = stub_client.post("/v1/predict", json={})
    assert response.status_code == 200
    assert response.json()["input"]["provided_fields"] == 0
