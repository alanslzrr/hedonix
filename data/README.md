# Data

| Path | Content | In Git |
|---|---|---|
| `raw/house_prices.csv` | 1,460 sales, 79 features and the price | yes |
| `external/data_description.txt` | Meaning of every field and category | yes |
| `interim/`, `processed/` | Reserved for derived files | no |

The sales come from the Ames Housing data, compiled by Dean De Cock and published in
2011: homes sold in Ames, Iowa, between 2006 and 2010. This is the training file of the
Kaggle competition *House Prices: Advanced Regression Techniques*. The copy used here
is identical to `house_prices.csv` of the
[scikit-learn MOOC](https://github.com/INRIA/scikit-learn-mooc), which marks missing
values with `?`.

Its SHA-256 is
`373b6b468fc68d42bba64888c6473aad6b9c4a5abdbf7d7dd85f3f4f0a000f0e`. The same value is
stored in the model metadata.

Do not edit the file. `AmesHousingLoader` applies the conventions for missing values.

## Reference

De Cock, D. (2011). Ames, Iowa: Alternative to the Boston Housing Data as an End of
Semester Regression Project. *Journal of Statistics Education*, 19(3).
<https://jse.amstat.org/v19n3/decock.pdf>

Kaggle. House Prices: Advanced Regression Techniques.
<https://www.kaggle.com/competitions/house-prices-advanced-regression-techniques>
