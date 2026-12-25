# Architecture decision records

Each record describes one significant decision: the context, the options, the choice
and its consequences.

| # | Decision |
|---|---|
| [0001](./0001-monorepo-structure.md) | Keep training, API and web application in one repository |
| [0002](./0002-git-workflow.md) | Use short-lived branches and Conventional Commits |
| [0003](./0003-postgresql-prediction-history.md) | Store the prediction history in PostgreSQL |
| [0004](./0004-small-artifacts-in-git.md) | Keep the dataset and the model artifact in Git |
| [0005](./0005-experiment-tracking-mlflow.md) | Track training runs with a local MLflow store |
| [0006](./0006-model-selection-xgboost.md) | Serve XGBoost and keep Ridge as the reference |
| [0007](./0007-evaluation-metric-rmse-log.md) | Evaluate with the RMSE of the logarithm of the price |
| [0008](./0008-api-framework-fastapi.md) | Serve the model with FastAPI and Pydantic |
| [0009](./0009-frontend-stack.md) | Build the web application with Next.js and Auth.js |
| [0010](./0010-nlp-parsing-strategy.md) | Extract fields from text with a language model and a fixed schema |
| [0011](./0011-assisted-appraisal-frontend.md) | Use a form with review steps instead of a chat |
| [0012](./0012-local-deployment-docker-compose.md) | Run the system locally with Docker Compose |
| [0013](./0013-complete-omitted-fields.md) | Complete omitted fields from similar homes |

## Adding a record

1. Copy [`0000-template.md`](./0000-template.md) to `NNNN-short-title.md` with the next
   number.
2. Add it to the table above.
3. Commit it with the change it describes.

An accepted record is updated when the implementation changes within the same
decision. When the decision itself changes, add a new record and set the old one to
`superseded by ADR-XXXX`.
