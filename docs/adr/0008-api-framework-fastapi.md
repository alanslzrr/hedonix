# ADR-0008: Serve the model with FastAPI and Pydantic

- **Status:** accepted
- **Date:** 2026-04-21, revised 2026-12-25
- **Deciders:** Alan Salazar

## Context

The inference service receives a partial set of 79 fields, validates it, runs the
pipeline and returns the price with its SHAP values. The pipeline is Python, and a
second hand-written list of the 79 fields would eventually differ from the training
schema.

## Considered options

1. **Flask with a validation library**: the OpenAPI document needs another
   extension.
2. **FastAPI with Pydantic**: validation and OpenAPI come from the same models.
3. **Model servers (BentoML, Ray Serve)**: batching and scaling features that a
   single-instance local service does not need.

## Decision

Option 2. The request model is generated from `hedonix_ml.io.Schema` at import time. The
web contract is generated from that request model.

The code is divided into four layers:

| Layer | Content |
|---|---|
| `api/` | Routers and HTTP models |
| `services/` | The prediction workflow: complete, predict, explain |
| `domain/` | Result types without FastAPI or scikit-learn imports |
| `infra/` | Model loading and logging |

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/v1/predict` | Price, SHAP contributions and count of completed fields |
| `GET` | `/v1/model/info` | Metadata and metrics of the loaded artifact |
| `GET` | `/healthz` | The process answers |
| `GET` | `/readyz` | The model is loaded; 503 otherwise |

## Consequences

- Values with a wrong type or out of range, category codes that do not exist in the
  dataset and unknown field names are rejected with 422 before they reach the model.
  The error lists the field and, for a code, the valid ones.
- The artifact and the SHAP explainer are created once at startup.
- The service has no authentication. Docker Compose publishes its port on the
  loopback interface only; the web application calls it over the internal network.

## Links

- [ADR-0009: web application](./0009-frontend-stack.md)
- [ADR-0013: completing omitted fields](./0013-complete-omitted-fields.md)
