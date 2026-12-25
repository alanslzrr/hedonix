# ADR-0001: Keep training, API and web application in one repository

- **Status:** accepted
- **Date:** 2026-04-21, revised 2026-12-24
- **Deciders:** Alan Salazar

## Context

The project has three parts with different dependencies and life cycles: an
offline training package, an inference service and a web application. They share
one contract, the 79 input fields of the dataset. A change to that contract has
to reach all three parts at the same time.

## Considered options

1. **Flat layout**: all sources under the repository root, with one Python
   environment for training and serving.
2. **`apps/` and `packages/` with a JavaScript task runner**: common for
   TypeScript monorepos. Python packages stay outside its task graph.
3. **`apps/`, `ml/`, `data/`, `models/`, `docs/`**: services under `apps/`, the
   training package under `ml/`, and data and artifacts beside them.

## Decision

Option 3. Training is a pipeline that produces a file, not a service, so it does
not belong under `apps/`. The Python packages form one `uv` workspace with a
single lock file. The API imports `hedonix_ml`, so the classes that transform a
request are the ones that transformed the training data.

## Consequences

- A change to the input schema, its API model and its web contract fits in one
  commit. CI fails when the generated web contract is out of date.
- The API image contains pandas, scikit-learn, XGBoost and SHAP, because
  preprocessing and explanations run at request time. Tools used only for
  training or analysis (MLflow, plotting libraries, Jupyter) are dependency
  groups of the workspace root and are not installed in the image.
- There are three `pyproject.toml` files. The root one holds tool configuration
  and development dependencies.

## Links

- [ADR-0004: data and artifacts in Git](./0004-small-artifacts-in-git.md)
- [ADR-0008: inference service](./0008-api-framework-fastapi.md)
- [ADR-0009: web application](./0009-frontend-stack.md)
