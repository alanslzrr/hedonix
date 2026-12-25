# ADR-0013: Complete omitted fields from similar homes

- **Status:** accepted
- **Date:** 2026-12-24, revised 2026-12-25
- **Deciders:** Alan Salazar

## Context

The model is trained on rows with 79 fields. A description states a small part of them.
The preprocessing cannot distinguish "not stated" from "absent": a missing
kitchen quality is encoded as `NA`, below the worst grade, and missing floor areas add
up to zero. Partial inputs were therefore priced about 30% too low.

## Considered options

1. **Send the row with empty fields**
2. **Fill with the median or the most frequent value** of the dataset. Values can
   contradict each other, such as a large house with small floors.
3. **Fill from the most similar homes** given the stated fields
4. **Train a second model on a short list of fields**. It would ignore everything else
   that the user states.

## Decision

Option 3, in
[`SimilarHomesCompleter`](../../ml/src/hedonix_ml/features/completion.py). The distance
between the input and each dataset home adds the differences of the stated numeric
fields, in standard deviations, and one for each different category. Omitted fields
take the median or the most frequent value of the five nearest homes. Stated values
are never changed.

Options 1 and 3 were compared by hiding fields of complete rows. "Description" keeps
the 23 fields of the parser template, and "essential" keeps 6.

| Hold-out, 292 sales | Median absolute error | Median signed error | RMSE-log |
|---|---:|---:|---:|
| All fields | 5.7% | +0.1% | 0.125 |
| Description, empty fields | 30.5% | −30.0% | 0.392 |
| Description, completed | 6.1% | −0.4% | 0.143 |
| Essential, empty fields | 36.4% | −35.6% | 0.501 |
| Essential, completed | 7.9% | −1.1% | 0.176 |

The table refers to the served XGBoost model. The step is also necessary with the Ridge
reference: with empty fields its median error is 75.9% and 92.1%, and with completed
fields 6.1% and 9.1%.

Five neighbours were chosen over fifteen by cross-validation inside the training split
(RMSE-log 0.126 and 0.127 for the first case). The values come from
[`partial_input_report.json`](../../models/partial_input_report.json), which
`uv run python -m hedonix_ml.evaluation.partial_input` writes.

## Consequences

- The API reports how many fields were stated and how many were completed, and the web
  application shows both numbers.
- SHAP values also refer to completed fields, so an explanation can mention a value
  that the user did not give.
- The hidden fields were chosen by hand. The error for a real description depends on
  which fields it states and on the parser.
- The API needs the dataset at startup. It already needed it for the SHAP background.

## Links

- [ADR-0008: inference service](./0008-api-framework-fastapi.md)
- [ADR-0010: description parser](./0010-nlp-parsing-strategy.md)
- [Model card](../model-card.md)
