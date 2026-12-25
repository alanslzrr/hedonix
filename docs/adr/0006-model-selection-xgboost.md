# ADR-0006: Serve XGBoost and keep Ridge as the reference

- **Status:** accepted
- **Date:** 2026-04-21, revised 2026-12-25
- **Deciders:** Alan Salazar

## Context

The model predicts a price from 79 numeric and categorical fields with 1,458 usable
sales. The user sees the features that moved the estimate, so the application needs an
exact explanation for each home.

## Considered options

1. **Ridge regression** on the engineered features
2. **Random forest**
3. **Gradient boosting**: XGBoost, LightGBM or CatBoost

Ridge and XGBoost were trained with the same preprocessing. The others were not
measured in this repository.

## Decision

XGBoost is served. Ridge is trained in every run and reported beside it.

| | Ridge | XGBoost |
|---|---:|---:|
| Cross-validation RMSE-log (mean ± SD, 5 folds) | 0.1148 ± 0.0111 | 0.1164 ± 0.0073 |
| Hold-out RMSE-log (292 sales) | 0.1261 | 0.1246 |
| Hold-out MAE | $13,026 | $12,686 |
| Hold-out median absolute error | 5.4% | 5.7% |

**The two models are equivalent in accuracy.** Ridge has the lower error in three of
five folds. The mean paired difference is 0.0016, and its deviation between folds is
0.0080. On the hold-out rows, XGBoost has the lower RMSE-log and MAE, and Ridge the
lower median error. The data does not favour either model.

Two reasons keep XGBoost as the served model:

- **Explanations.** The API already explains the tree model with exact SHAP values,
  which include the interactions between features. Ridge would need a second explainer
  and new tests, without a gain in accuracy.
- **Empty fields.** The API completes omitted fields before the prediction
  ([ADR-0013](./0013-complete-omitted-fields.md)). If that step is bypassed, both
  models fail, but Ridge fails more: with 23 stated fields and the others empty, the
  median error is 30.5% with XGBoost and 75.9% with Ridge.

Ridge would be an equally valid choice, and it is the simpler model.

## Hyperparameters

**Ridge.** The regularisation is chosen from 1, 3, 10, 30, 100, 300 and 1,000 by
five-fold cross-validation inside the training split
([`tuning.py`](../../ml/src/hedonix_ml/training/tuning.py)). The result is 300:

| Alpha | 1 | 3 | 10 | 30 | 100 | 300 | 1,000 |
|---|---:|---:|---:|---:|---:|---:|---:|
| RMSE-log | 0.1203 | 0.1194 | 0.1181 | 0.1169 | 0.1154 | 0.1148 | 0.1198 |

The cross-validation error of Ridge in the first table repeats the search inside each
fold, so the choice does not lower it.

**XGBoost.** The nine values in
[`boosting.py`](../../ml/src/hedonix_ml/models/boosting.py) are taken from a public
Kaggle notebook,
[Stacked Regressions: Top 4% on LeaderBoard](https://www.kaggle.com/code/serigne/stacked-regressions-top-4-on-leaderboard).
No search was run in this repository. The notebook tuned them on the complete 1,460
rows, which contain the ones that this project holds out. The XGBoost results may
therefore be slightly optimistic.

## Revision of 2026-12-25

Earlier versions of this record used Ridge with an alpha of 1, which had not been
tuned. They gave the plausibility of the explanations as the reason for XGBoost, because
that Ridge model assigned negative coefficients to the basement area and to quality times
area. This was an effect of the weak regularisation: with the chosen alpha, the same
coefficients are positive ([`test_tuning.py`](../../ml/tests/test_tuning.py)). The argument
was removed. The cross-validation error of Ridge also fell, from 0.1203 to 0.1148.

## Consequences

- Replacing XGBoost with Ridge would not lose accuracy on complete rows or with 23 stated
  fields. With 6 stated fields, the median error would be 9.1% instead of 7.9%.
  `--model ridge` trains Ridge as the served model, but `PipelineSHAPExplainer`
  only supports tree models, so the API would need a linear explainer.
- A search of the XGBoost values inside the training split would remove the doubt about
  them. It has not been done.

The figures come from [`evaluation_report.json`](../../models/evaluation_report.json) and
[`partial_input_report.json`](../../models/partial_input_report.json).

## Links

- [Model card](../model-card.md)
- [ADR-0007: evaluation metric](./0007-evaluation-metric-rmse-log.md)
- [SHAP TreeExplainer](https://shap.readthedocs.io/en/latest/generated/shap.TreeExplainer.html)
