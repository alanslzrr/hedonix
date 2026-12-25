# `hedonix-api`

FastAPI service that loads the trained pipeline, completes omitted fields, predicts the
price and returns the SHAP values of the most important features
([ADR-0008](../../docs/adr/0008-api-framework-fastapi.md)).

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/healthz` | The process is running |
| `GET` | `/readyz` | The model is loaded; 503 otherwise |
| `GET` | `/v1/model/info` | Model version, metrics and dataset hash |
| `POST` | `/v1/predict` | Price and explanation for one home |

The OpenAPI document is at `/openapi.json` and the interactive documentation at `/docs`.

## Run

From the repository root:

```bash
uv sync --all-groups
uv run --package hedonix-api uvicorn app.main:app --reload --port 8000

curl -X POST http://localhost:8000/v1/predict \
  -H "Content-Type: application/json" \
  -d '{"OverallQual": 7, "GrLivArea": 1800, "GarageCars": 2}'
```

All 79 fields are optional. An unknown field name, a category code that is not in the
dataset or a value out of range is rejected with 422. The response states how many were provided and how many were
completed from similar homes.

## Structure

```
src/app/
├── api/        routers, request and response models, dependencies
├── services/   prediction and explanation
├── domain/     data classes without framework imports
├── infra/      model loader, logging
├── config.py   settings from environment variables
└── main.py     application factory
```

Settings are listed in [`.env.example`](./.env.example). The service has no
authentication and is meant to be reached only by the web application.
