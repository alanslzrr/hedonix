# ADR-0010: Extract fields from text with a language model and a fixed schema

- **Status:** accepted
- **Date:** 2026-04-21, revised 2026-12-25
- **Deciders:** Alan Salazar

## Context

A user can write, for example, "three-bedroom ranch in North Ames, built in 1962,
attached one-car garage". The model needs `BedroomAbvGr=3`, `HouseStyle=1Story`,
`Neighborhood=NAmes`, `YearBuilt=1962`, `GarageType=Attchd` and `GarageCars=1`. The
text can mention any of 79 fields in any wording.

## Considered options

1. **Rules per field**: deterministic and fast. The number of synonyms makes the
   rule set grow with every field.
2. **Named-entity recognition**: needs a labelled corpus, which does not exist for
   this schema.
3. **One call to a language model with structured output**
4. **An agent with lookup tools or examples retrieved from earlier parses**: more
   calls and more state for each description.

## Decision

Option 3. The web application sends the description and the field contract in one
request and validates the JSON that comes back. Every value passes the same checks as
a manual entry, and categories that the model was not trained with are discarded.

The request contains a JSON Schema with the 79 fields and the category codes of the
dataset. Every field is required and can be `null`, so the model has to decide on each
one. With optional fields, a local model of nine billion parameters returned fewer of
the stated values. The cost is a longer answer.

The request sets the temperature and the presence penalty to 0. Without these values, the
server applies its own defaults, which for the evaluated model are a temperature of 1 and
a presence penalty of 1.5. Extraction needs the most probable value, and a presence penalty
discourages the repeated tokens of a long JSON object. Both values can be changed or left
out through the environment, because some providers reject them. The
[evaluation](../../ml/evals/nlp_parser/README.md#sampling-settings) compares the settings.

The endpoint is configurable. Any server that implements the OpenAI Chat Completions
API works, including a local one, so descriptions do not have to leave the machine.
Without a custom endpoint, the OpenAI API is used.

| Limit | Behaviour |
|---|---|
| Input length | 2,000 characters; longer texts are rejected before the call |
| Time | Configurable timeout; the form stays usable for manual entry |
| Rate | Requests per user and minute, counted in memory |
| Failure | A structured error, never a partially validated result |
| Logging | Request id, model, latency and field count; not the text |

The parser never requests an estimate. The user reviews the fields first.

## Evaluation

[`ml/evals/nlp_parser`](../../ml/evals/nlp_parser/README.md) contains two sets and
their results. One is rendered from dataset rows with a sentence template that
contains most dataset codes, so it measures copying more than understanding. The
other has 30 descriptions without codes. They are reported separately. Ten more
descriptions were used to develop the request and to choose the sampling settings, and
are not part of the results. The evaluation needs a running model and is not part of CI.

## Consequences

- Results depend on the configured model. They can vary slightly between runs, also with
  a temperature of 0.
- The parser omits stated fields. It leaves out the overall quality in most texts of the
  template set and the living area in about four of ten texts of the natural set, and
  these two fields matter most for the price. The review step shows both even if they are
  empty.
- Not every compatible server enforces the schema. A category in other words is
  discarded unless it has a synonym in
  [`schema.ts`](../../apps/web/src/lib/housing/schema.ts).

## Extension: readiness questions

When the form has little information, the application asks up to five questions. The
score and the choice of questions follow fixed rules in
[`scoring.ts`](../../apps/web/src/lib/readiness/scoring.ts). A language model can
rewrite the wording if `HEDONIX_READINESS_LLM_ENABLED=true`; it cannot add fields or
change the score.

## Links

- [ADR-0011: assisted appraisal workflow](./0011-assisted-appraisal-frontend.md)
- [ADR-0013: completing omitted fields](./0013-complete-omitted-fields.md)
