# `hedonix-ml`

Data loading, features, training, evaluation and explanations. The API imports this
package, so training and serving use the same schema and transformers.

```
src/hedonix_ml/
├── io/              dataset loader, input schema, excluded rows
├── features/        imputation, derived features, encoders, completion of omitted fields
├── models/          Ridge and XGBoost factories
├── pipelines/       preprocessing and estimator in one scikit-learn pipeline
├── training/        split, choice of the Ridge regularisation, final fit, command line
├── evaluation/      metrics, partial inputs, description parser
├── explainability/  SHAP values for the pipeline
├── serialization/   artifact and metadata files
└── eda/             helpers used by the notebook
evals/nlp_parser/    descriptions and results for the parser
notebooks/           exploratory analysis
scripts/             figures, evaluation set and model of the live page
tests/
```

Run from the repository root:

```bash
uv sync --all-groups

uv run python -m hedonix_ml.training                     # train and evaluate both models
uv run python -m hedonix_ml.evaluation.partial_input     # error with omitted fields
uv run python ml/scripts/build_model_figures.py        # docs/images/model
uv run python ml/scripts/export_demo_model.py          # demo/model.json
uv run pytest ml/tests
```

On macOS, XGBoost needs the OpenMP library (`brew install libomp`).

Training runs are recorded with MLflow in a local SQLite file
([ADR-0005](../docs/adr/0005-experiment-tracking-mlflow.md)):

```bash
uv run mlflow ui --backend-store-uri sqlite:///mlruns/mlflow.db
```

The parser evaluation is described in
[`evals/nlp_parser/README.md`](./evals/nlp_parser/README.md).
