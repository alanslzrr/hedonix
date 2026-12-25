# Models

| File | Content | Written by |
|---|---|---|
| `hedonix-pipeline.joblib` | Fitted pipeline: preprocessing and XGBoost | `hedonix_ml.training` |
| `model_metadata.json` | Versions, date, dataset hash, metrics, feature names | `hedonix_ml.training` |
| `evaluation_report.json` | Cross-validation and hold-out results of both models | `hedonix_ml.training` |
| `holdout_predictions.csv` | Price and estimates for each hold-out sale | `hedonix_ml.training` |
| `partial_input_report.json` | Error when fields are omitted | `hedonix_ml.evaluation.partial_input` |

```bash
uv run python -m hedonix_ml.training
uv run python -m hedonix_ml.evaluation.partial_input
```

The results and limitations are in the [model card](../docs/model-card.md). The files
are small enough to stay in Git
([ADR-0004](../docs/adr/0004-small-artifacts-in-git.md)).

A joblib file can execute code when it is loaded. Only load files from a source you
trust.
