# Model card

Format based on Mitchell et al. (2019).

## Model

| | |
|---|---|
| File | [`models/hedonix-pipeline.joblib`](../models/hedonix-pipeline.joblib) |
| Task | Regression of the sale price in US dollars |
| Estimator | XGBoost `XGBRegressor` on the logarithm of the price |
| Input | 79 fields of the Ames Housing data, all optional in the API |
| Encoded features | 237 |
| Trained | 2026-12-25, scikit-learn 1.8.0, XGBoost 3.2.0, Python 3.14 |
| Licence | Apache-2.0 |

The pipeline imputes the lot frontage from the neighbourhood, derives 16 features,
encodes the neighbourhood by the median of the logarithm of its prices, applies `log1p` to skewed columns,
encodes categories and predicts. [`model_metadata.json`](../models/model_metadata.json)
records versions, the dataset hash and the feature names.

## Intended use

Demonstration and study of an explainable regression system: price estimates for
single homes sold in Ames, Iowa, between 2006 and 2010.

It is not suitable for real appraisals, for other places or years, or for decisions
that affect a person.

## Data

The Ames Housing data (De Cock, 2011) in the version of the Kaggle competition *House
Prices: Advanced Regression Techniques*: 1,460 sales with a known price. See
[`data/README.md`](../data/README.md).

Two sales with more than 4,000 sq ft and a price below $300,000 are removed before the
split. De Cock recommends removing every home above that size; the two expensive ones
are kept. The hold-out set therefore contains no very large home sold at a low price,
and the model should not be trusted on one.

## Evaluation

- 1,166 sales for training and 292 for the hold-out test, stratified by price
  quintile, seed 42.
- Five-fold cross-validation inside the training rows.
- The served file is fitted again on all 1,458 sales after the evaluation. The figures
  below describe the same configuration fitted on the training rows only.

| | Ridge | XGBoost (served) |
|---|---:|---:|
| Cross-validation RMSE-log (mean ± SD) | 0.1148 ± 0.0111 | 0.1164 ± 0.0073 |
| Cross-validation MAE | $15,298 | $14,867 |
| Cross-validation R² | 0.905 | 0.907 |
| Hold-out RMSE-log | 0.1261 | 0.1246 |
| Hold-out MAE | $13,026 | $12,686 |
| Hold-out R² | 0.924 | 0.928 |
| Hold-out median absolute error | 5.4% | 5.7% |
| Hold-out estimates within 10% of the price | 75.3% | 75.3% |
| Hold-out estimates within 20% of the price | 92.8% | 93.2% |
| Median signed error of the 26 hold-out sales below $100,000 | +15.0% | +14.4% |

Source: [`evaluation_report.json`](../models/evaluation_report.json) and
[`holdout_predictions.csv`](../models/holdout_predictions.csv).

**The two models are equivalent in accuracy.** Ridge has the lower cross-validation error
in three of five folds, and the mean difference (0.0016) is smaller than its deviation
between folds (0.0080). On the hold-out rows, XGBoost has the lower RMSE-log and MAE, and
Ridge the lower median error. XGBoost is served because the API already explains it with
exact SHAP values. It also fails less if the completion of omitted fields is bypassed:
with 23 stated fields, the median error is then 30.5%, against 75.9% with Ridge. Ridge
would be equally valid ([ADR-0006](./adr/0006-model-selection-xgboost.md)).

![RMSE-log of both models in each cross-validation fold](./images/model/cross-validation-folds.png)

![Predicted against actual price for the hold-out sales](./images/model/predicted-vs-actual.png)

![Relative error against actual price for the hold-out sales](./images/model/residuals.png)

**Cheap homes are overestimated.** For the 26 hold-out sales below $100,000, the median
signed error is +14.4% with XGBoost and +15.0% with Ridge. For all hold-out sales it is
+0.1% and +0.3%.

### Inputs with omitted fields

The table above uses complete rows. Users state fewer fields, and the API completes the
rest from similar homes. The effect was measured on the hold-out rows by hiding fields:

| Stated fields | XGBoost: median error | XGBoost: MAE | Ridge: median error | Ridge: MAE |
|---|---:|---:|---:|---:|
| All 79 | 5.7% | $12,686 | 5.4% | $13,026 |
| 23, the fields of the parser evaluation template | 6.1% | $15,162 | 6.1% | $14,774 |
| 6: living area, quality, year, neighbourhood, garage, bathrooms | 7.9% | $19,806 | 9.1% | $19,938 |

Overall quality is part of both reduced inputs. The parser omits it from most
descriptions of its template set, so the user should add it in the review step
([parser evaluation](../ml/evals/nlp_parser/README.md)).

Source: [`partial_input_report.json`](../models/partial_input_report.json) and
[ADR-0013](./adr/0013-complete-omitted-fields.md).

### Hyperparameters

The regularisation of Ridge (alpha 300) was chosen from seven values by five-fold
cross-validation inside the training split. The cross-validation error in the table
repeats this choice in each fold.

The XGBoost values were not tuned in this repository. They are taken from a public
Kaggle notebook,
[Stacked Regressions: Top 4% on LeaderBoard](https://www.kaggle.com/code/serigne/stacked-regressions-top-4-on-leaderboard),
which used the complete 1,460 rows, including the ones held out here. The XGBoost
results may be slightly optimistic for that reason.

## Explanations

`PipelineSHAPExplainer` computes exact SHAP values for the tree model with 50 dataset
rows as background. The values are additive on the logarithm of the price. The dollar
amount shown next to each feature is an approximation, so the amounts do not add up
exactly to the estimate.

![Distribution of SHAP values of the most important features on the hold-out sales](./images/model/shap-summary.png)

A SHAP value describes how the model used a feature. It does not say that changing the
feature would change the price of the house. Correlated features share their
contribution. For omitted fields, the value refers to the completed content.

## Limitations

- One city, five years and 1,458 sales. Prices are not adjusted for inflation.
- The estimate has no interval. The errors above are the only indication of its
  uncertainty.
- Values outside the training range are accepted. Trees do not extrapolate, so the
  estimate stops growing.
- Neighbourhood is among the most important inputs. It can carry social and economic
  differences that a real appraisal would have to examine.

## Reproduction

```bash
uv sync --all-groups
uv run python -m hedonix_ml.training
uv run python -m hedonix_ml.evaluation.partial_input
uv run python ml/scripts/build_model_figures.py
```

## References

- De Cock, D. (2011). Ames, Iowa: Alternative to the Boston Housing Data as an End of
  Semester Regression Project. *Journal of Statistics Education*, 19(3).
  <https://jse.amstat.org/v19n3/decock.pdf>
- Kaggle. House Prices: Advanced Regression Techniques.
  <https://www.kaggle.com/competitions/house-prices-advanced-regression-techniques>
- Lundberg, S. M., and Lee, S.-I. (2017). A Unified Approach to Interpreting Model
  Predictions. *NeurIPS*.
- Mitchell, M., et al. (2019). Model Cards for Model Reporting. *FAT\* '19*.
