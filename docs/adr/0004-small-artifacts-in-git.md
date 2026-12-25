# ADR-0004: Keep the dataset and the model artifact in Git

- **Status:** accepted
- **Date:** 2026-04-21, revised 2026-12-24
- **Deciders:** Alan Salazar

## Context

The API must load the exact file that training produced, and a fresh clone must
run without credentials. The files are small:

| File | Size |
|---|---:|
| `data/raw/house_prices.csv` | 452 KB |
| `models/hedonix-pipeline.joblib` | 1.7 MB |
| Reports and metadata in `models/` | under 50 KB |

## Considered options

1. **Git**
2. **Git LFS**: an extra client, useful for files that are large or change often.
3. **An artifact store such as DVC with remote storage**: needs storage and
   credentials.
4. **MLflow artifacts only**: the run directory is local and not versioned.

## Decision

Option 1. At this size the alternatives add a setup step and solve no problem that
the project has.

## Consequences

- `git clone` contains everything that the API and the tests need.
- `models/model_metadata.json` stores the SHA-256 of the dataset, the library
  versions and the metrics, so an artifact can be traced to its input.
- Binary diffs cannot be read. The reports in `models/` are text and show what a
  retraining changed.
- The decision should be reviewed if the artifact grows beyond tens of megabytes.

## Links

- [ADR-0005: experiment tracking](./0005-experiment-tracking-mlflow.md)
