# ADR-0007: Evaluate with the RMSE of the logarithm of the price

- **Status:** accepted
- **Date:** 2026-04-21, revised 2026-12-25
- **Deciders:** Alan Salazar

## Context

Sale prices are right-skewed (skewness 1.88 in the raw data, 0.12 after `log1p`).
An error of $10,000 matters more for a $100,000 house than for a $500,000 one, so the
metric has to measure relative error.

## Considered options

1. **MAE in dollars**: easy to read, dominated by expensive houses.
2. **RMSE in dollars**: dominated by the largest errors on expensive houses.
3. **Mean absolute percentage error**: relative, but it penalises overestimates
   more than underestimates and is not the loss that the models optimise.
4. **RMSE on `log1p(SalePrice)`**

## Decision

Option 4 is the primary metric. It weights relative errors equally over the price
range, and it equals the squared-error loss that both models minimise on the transformed
target.

MAE, R² and the median absolute percentage error in dollars are reported with it,
because the logarithmic error is hard to interpret.

**Validation.** 20% of the sales are held out, stratified by price quintile. The other
80% are used for 5-fold cross-validation with shuffling. Both steps use seed 42.
Decisions are made on the cross-validation results.

**Target transform.** `TransformedTargetRegressor(func=np.log1p, inverse_func=np.expm1)`
is part of the serialised pipeline, so every caller receives dollars.

## Consequences

- A single 80/20 split has its own sampling error. Differences between models smaller
  than the deviation between folds are reported as ties.

## Links

- [Model card](../model-card.md)
- [ADR-0006: served model](./0006-model-selection-xgboost.md)
