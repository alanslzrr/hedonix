# Evaluation of the description parser

The evaluation sends descriptions to the running web application and compares the returned
fields with the expected ones.

## Sets

| File | Descriptions | Stated fields | Use |
|---|---:|---:|---|
| `natural_examples.jsonl` | 30 | 317 | Results |
| `examples.jsonl` | 120 | 2,760 | Results |
| `development_examples.jsonl` | 10 | 107 | Development of the request and choice of the sampling settings |

- **Natural set.** The texts were written one by one for this repository, without a
  template and without dataset codes. They are not messages from users.
- **Template set.** The texts are generated from dataset rows with one sentence template
  and contain most of the dataset codes, such as `1Story` or `NAmes`. The set measures
  whether written values reach the correct field. It does not measure the understanding of
  free text. Every text states the same 23 fields.
- **Development set.** The texts have the same style as the natural set. They are not part
  of the results.

## Labels

The labels of the natural and development sets were written by hand with this rule. The
meaning of each field and code comes from
[`data_description.txt`](../../../data/external/data_description.txt).

- **Stated.** The text gives the value of the field, or the definition of the field leaves
  only one possible value. A home without a basement has the code `NA` in five basement
  fields and the value 0 in the others. A home on one floor has a second floor of 0 square
  feet and a first floor as large as its living area. These values, which follow from the
  text without being written in it, are also listed in `implied_fields`.
- **Not scored.** The text mentions the subject, but more than one code or value fits.
  Examples are the building type of a townhouse whose position in the row is not given,
  and the half baths of a home described only as "two baths". These fields are listed in
  `not_scored` and count neither for nor against the parser.
- **Unstated.** All other fields. General words such as "house" or "ranch" do not state
  the building type, and usual values, such as a home without functional problems, do not
  count as stated.

**The labels of the natural set were completed after the first results were known.** The
first version had 267 labels and omitted values that the texts state, so some correct
answers counted as errors. Applying the rule to all 30 texts added 53 labels and changed 3
to not scored. The labels depend on the text and the field definitions and not on the
answers of a model, but they were not written blind. `ml/tests/test_nlp_parser_labels.py`
checks their consistency.

## Metrics

- **Recall**: stated fields that were returned with the expected value. An omission and a
  wrong value lower it.
- **Accuracy**: returned stated fields that have the expected value.
- **Unstated values**: returned fields that the text does not state. They are counted
  apart, because the text contains no evidence for or against them. The user has to remove
  them if they are wrong.
- **Latency**: time of the parser request in the web application.

Values must be equal to the expected ones, without a tolerance. A failed request returns
no fields and lowers the recall.

## Results

Model `qwen3.5:9b` in Ollama 0.40.25, temperature 0, presence penalty 0, one run for each
set on 25 December 2026 (UTC):

| | Natural set | Template set |
|---|---:|---:|
| Descriptions | 30 | 120 |
| Stated fields | 317 | 2,760 |
| Returned | 232 | 2,495 |
| Returned with the expected value | 226 | 2,480 |
| **Recall** | 71.3% | 89.9% |
| **Accuracy** | 97.4% | 99.4% |
| **Unstated values** | 31 (1.0 per description) | 513 (4.3 per description) |
| Values that are not scored | 11 | 0 |
| Failed requests | 0 | 1 |
| Median latency | 10.1 s | 12.9 s |
| 95th percentile latency | 14.6 s | 16.3 s |

- **Omitted fields.** The template describes the overall quality and condition in words,
  such as "very good", and the parser usually does not convert them to the scale of 1 to
  10. In the natural set, the parser omits the living area from 11 of 28 descriptions.
  Overall quality and living area are the two fields with the highest correlation with the
  price ([exploratory analysis](../../../docs/eda/report.md)), so the user has to check
  them in the review step.
- **Implied values.** The natural set has 50 values that follow from the text without
  being written in it, and the parser returned 9 of them. Without these values, the recall
  is 217 of 267 (81.3%).
- **Wrong values.** In the natural set: `OverallQual` (3), `Neighborhood` (1),
  `PavedDrive` (1), `OverallCond` (1). In the template set: `OverallCond` (9),
  `OverallQual` (6).
- **Unstated values.** The most frequent ones in the natural set are `Functional` (8),
  `BldgType` (6), `GarageFinish` (3), and in the template set `BsmtFinSF1` (79),
  `ExterCond` (52), `ExterQual` (52), `Functional` (41). Of the 513 values in the template
  set, 329 agree with the dataset row of the home and the others are wrong.
- **Baseline.** `gpt-5.4-mini` was measured on the template set on 17 May 2026, with an
  earlier request format (`baseline-gpt-5.4-mini.json`). Its answers were not stored, so
  they cannot be scored with the metrics above. The recorded accuracy of 99.4% refers to
  all 2,740 returned fields, stated or not, and accepts a difference of one in counts,
  years and ratings and of 10% in areas. With that metric, `qwen3.5:9b` reaches 93.9% on
  3,008 fields.

Most frequently omitted fields:

| Natural set | Omitted | Template set | Omitted |
|---|---:|---|---:|
| `GrLivArea` | 11 of 28 | `OverallCond` | 100 of 120 |
| `FullBath` | 9 of 26 | `OverallQual` | 100 of 120 |
| `1stFlrSF` | 6 of 7 | `CentralAir` | 15 of 120 |
| `2ndFlrSF` | 6 of 7 | `GarageType` | 8 of 120 |
| `HalfBath` | 6 of 11 | `GarageArea` | 7 of 120 |
| `BsmtFinSF2` | 5 of 5 | `GarageCars` | 7 of 120 |
| `BsmtUnfSF` | 4 of 5 | `TotalBsmtSF` | 6 of 120 |
| `Neighborhood` | 4 of 28 | `BsmtExposure` | 3 of 120 |

The counts of the template set include the 23 fields of the failed request. According to
the log of the Ollama server, that answer reached the output limit of 3,000 tokens.

The reports `results-qwen3.5-9b-natural.json` and `results-qwen3.5-9b-template.json` list
every field. The answers are in `responses-qwen3.5-9b-*.jsonl`.

**Latency.** It was measured on an Apple M4 Pro with 24 GB of memory, one request at a
time, with the system running in Docker Compose and other programs open.

### Sampling settings

Ollama applies a temperature of 1 and a presence penalty of 1.5 to this model if the
request does not contain other values. The settings were compared on the development set
only:

| Temperature and presence penalty | Recall | Accuracy | Unstated values | Failed requests |
|---|---:|---:|---:|---:|
| Server defaults (1 and 1.5) | 77.6% | 93.3% | 9 | 0 |
| Temperature 0, default penalty (1.5) | 71.0% | 97.4% | 4 | 1 |
| **Both 0** | 77.6% | 97.6% | 13 | 0 |
| Both 0, second run | 77.6% | 97.6% | 12 | 0 |

Both values at 0 gave the same recall as the server defaults and a higher accuracy, but
more unstated values. This setting was chosen before the final runs of the other two sets.
Ten descriptions are few, and the differences correspond to a small number of fields. The
second run returned one value less than the first (`MasVnrType` in one description), so a
temperature of 0 does not make the answers fully reproducible. The failed request was an
answer cut off at the output limit of that time, 1,600 tokens.

The answers and reports are in `development/`.

### Earlier runs

The first runs used the server defaults. Their answers were scored again with the
completed labels (`earlier-runs/`):

| | Natural set | Template set |
|---|---:|---:|
| Recall | 75.1% | 89.1% |
| Accuracy | 98.3% | 98.2% |
| Unstated values | 39 | 704 |
| Failed requests | 0 | 1 |

On the natural set, the current settings gave a lower recall than this first run (71.3%
against 75.1%) and fewer unstated values. On the template set, the recall is higher (89.9%
against 89.1%). One run for each setting does not show whether these differences are
systematic. The settings were not changed afterwards, because the two sets are not used to
choose them.

Two other runs of the natural set are recorded:

- `results-natural-output-limit-1600.json`: the current sampling settings with an output
  limit of 1,600 tokens. One answer was cut off and failed, and the recall was 69.7%. The
  limit was raised to 3,000 tokens, and both sets were run again from the start.
- `results-natural-first-format.json`: the first request format, with 4 failed requests.
  Its answers were not stored, so the file keeps the first labels and metrics: an accuracy
  of 84.3% and a coverage of 56.2% of 267 fields. This result led to the current format,
  which was developed with the development set. The natural set is therefore not a fully
  independent test.

## Run the evaluation

The system must be running with a language model, as described in the [quick
start](../../../README.md#quick-start). Responses are appended to a file, so an
interrupted run continues with the same command.

```bash
export HEDONIX_EVAL_PASSWORD='your-password'

uv run python -m hedonix_ml.evaluation.nlp_parser \
  --base-url http://localhost:3100 \
  --examples ml/evals/nlp_parser/natural_examples.jsonl \
  --responses natural-responses.jsonl \
  --output natural-report.json
```

Use `examples.jsonl` for the template set. Without `--base-url`, the command scores an
existing response file, such as `responses-qwen3.5-9b-natural.jsonl`. It exits with an
error if the recall is below `--min-recall`, 0.70 by default. The web application accepts
20 descriptions per minute; with a faster model, set `HEDONIX_NLP_RATE_LIMIT_REQUESTS` to a
higher value in `.env`.

The template set is generated with:

```bash
uv run python ml/scripts/build_nlp_parser_eval_set.py
```
