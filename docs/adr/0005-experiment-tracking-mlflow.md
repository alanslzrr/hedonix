# ADR-0005: Track training runs with a local MLflow store

- **Status:** accepted
- **Date:** 2026-04-21, revised 2026-12-24
- **Deciders:** Alan Salazar

## Context

Each training run has parameters and metrics that need to be compared with earlier
runs. Tracking must work offline and without an account.

## Considered options

1. **Log files or CSV**: no setup, no way to query or compare.
2. **MLflow with a local store**
3. **Hosted trackers (Weights & Biases, Comet, Neptune)**: better collaboration
   features, but they need an account and a network connection.

## Decision

Option 2, with the SQLite backend at `mlruns/mlflow.db`. The file-based backend was
used first; MLflow has deprecated it.

| Concern | Where it is stored |
|---|---|
| Parameters and metrics of every run | MLflow, not versioned |
| Metrics and hold-out predictions of the committed model | `models/*.json`, `models/holdout_predictions.csv` |
| The model | `models/hedonix-pipeline.joblib` |

## Consequences

- `uv run mlflow ui --backend-store-uri sqlite:///mlruns/mlflow.db` shows the
  local runs.
- The run history does not travel with the repository. The results that support the
  documentation are therefore written to `models/` as well.
- MLflow is a development dependency and is not installed in the API image.

## Links

- [ADR-0004: data and artifacts in Git](./0004-small-artifacts-in-git.md)
- [MLflow tracking](https://mlflow.org/docs/latest/ml/tracking/)
