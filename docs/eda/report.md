# Exploratory data analysis

Findings that determine the preprocessing. The figures come from
[`01_eda.ipynb`](../../ml/notebooks/01_eda.ipynb), which uses the helpers in
`hedonix_ml.eda`.

## Shape

1,460 rows and 81 columns: `Id`, 79 features and `SalePrice`.

The file marks missing values with `?`. In 15 categorical columns, a missing value means
that the home does not have the element (no pool, no basement). The loader stores the
category `NA` in those columns and a real missing value in the others.

## Price

| | |
|---|---:|
| Mean | $180,921 |
| Median | $163,000 |
| Standard deviation | $79,443 |
| Minimum and maximum | $34,900 and $755,000 |
| Skewness | 1.88 |
| Skewness of `log1p(SalePrice)` | 0.12 |

The model is fitted on `log1p(SalePrice)`, so errors are proportional to the price
([ADR-0007](../adr/0007-evaluation-metric-rmse-log.md)).

## Missing values

After the conversion above, 349 of 118,260 cells are missing (0.3%), in four columns:

| Column | Missing | Share | Treatment |
|---|---:|---:|---|
| `LotFrontage` | 259 | 17.7% | Median of the neighbourhood |
| `GarageYrBlt` | 81 | 5.5% | Median, together with `HasGarage` = 0 and `GarageAge` = 0. These are the 81 homes without a garage |
| `MasVnrArea` | 8 | 0.5% | Median |
| `Electrical` | 1 | 0.1% | Separate category |

The 15 columns with the category `NA` are `Alley`, `BsmtCond`, `BsmtExposure`,
`BsmtFinType1`, `BsmtFinType2`, `BsmtQual`, `Fence`, `FireplaceQu`, `GarageCond`,
`GarageFinish`, `GarageQual`, `GarageType`, `MasVnrType`, `MiscFeature` and `PoolQC`.

## Numeric features

20 of the 28 numeric features have an absolute skewness above 0.75 and are transformed
with `log1p`. The highest values are `MiscVal` (24.5), `PoolArea` (14.8), `LotArea`
(12.2), `3SsnPorch` (10.3) and `LowQualFinSF` (9.0).

Highest Pearson correlations with the price:

| Feature | r | Feature | r |
|---|---:|---|---:|
| `OverallQual` | 0.791 | `1stFlrSF` | 0.606 |
| `GrLivArea` | 0.709 | `FullBath` | 0.561 |
| `GarageCars` | 0.640 | `TotRmsAbvGrd` | 0.534 |
| `GarageArea` | 0.623 | `YearBuilt` | 0.523 |
| `TotalBsmtSF` | 0.614 | `YearRemodAdd` | 0.507 |

Several pairs of features carry similar information:

| Pair | r |
|---|---:|
| `GarageCars`, `GarageArea` | 0.882 |
| `YearBuilt`, `GarageYrBlt` | 0.826 |
| `GrLivArea`, `TotRmsAbvGrd` | 0.825 |
| `TotalBsmtSF`, `1stFlrSF` | 0.820 |

No column is removed. A linear model needs a strong regularisation for this reason: the
cross-validation of the training split selects an alpha of 300 for Ridge
([ADR-0006](../adr/0006-model-selection-xgboost.md)). In SHAP values, correlated features
share a contribution.

## Categorical features

Some columns are almost constant: `Utilities` (99.9% `AllPub`), `Street` (99.6%
`Pave`), `PoolQC` (99.5% `NA`), `Condition2` (99.0% `Norm`) and `RoofMatl` (98.2%
`CompShg`). They are kept, and categories with fewer than ten rows are grouped.

`Neighborhood` has 25 values, and the mean price of the most expensive one is 3.4 times
that of the cheapest:

| Highest | Mean price | Lowest | Mean price |
|---|---:|---|---:|
| `NoRidge` | $335,295 | `MeadowV` | $98,576 |
| `NridgHt` | $316,271 | `IDOTRR` | $100,124 |
| `StoneBr` | $310,499 | `BrDale` | $104,494 |

The pipeline adds the median of the logarithm of the price per neighbourhood as
`NeighborhoodPriceLog`, without smoothing. A neighbourhood that is not in the training
rows receives the median of all rows. The medians are computed inside each
cross-validation fold.

## Large homes sold at a low price

De Cock (2011) recommends removing homes with more than 4,000 sq ft. There are four:

| Id | Living area | Price | Sale condition | Overall quality |
|---:|---:|---:|---|---:|
| 524 | 4,676 | $184,750 | `Partial` | 10 |
| 692 | 4,316 | $755,000 | `Normal` | 10 |
| 1183 | 4,476 | $745,000 | `Abnorml` | 10 |
| 1299 | 5,642 | $160,000 | `Partial` | 10 |

Only 524 and 1299 are removed. Their price is far below that of comparable homes, and
the data describes both as not completed when they were last assessed. The other two are rare but
consistent with their size and quality.

## Dates

Homes were built between 1872 and 2010 and sold between 2006 and 2010. The pipeline
adds the age at the time of sale for the house, the last remodelling and the garage.
The mean house age is 37 years.

## Resulting preprocessing

| Step | Module in `hedonix_ml` |
|---|---|
| Remove two sales before the split | `io.outliers` |
| Impute `LotFrontage` by neighbourhood | `features.imputation` |
| Add 16 derived features: areas, bathrooms, ages, presence flags, quality times area | `features.derived` |
| Encode the neighbourhood by the median of the logarithm of the price | `features.target_encoding` |
| Impute, transform skewed columns, encode categories | `features.builders`, `features.ordinal` |
| Predict the logarithm of the price | `pipelines.builders` |

## Sources

- De Cock, D. (2011). Ames, Iowa: Alternative to the Boston Housing Data as an End of
  Semester Regression Project. *Journal of Statistics Education*, 19(3).
  <https://jse.amstat.org/v19n3/decock.pdf>
- Field descriptions:
  [`data/external/data_description.txt`](../../data/external/data_description.txt)
