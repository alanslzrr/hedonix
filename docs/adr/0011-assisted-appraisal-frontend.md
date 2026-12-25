# ADR-0011: Use a form with review steps instead of a chat

- **Status:** accepted
- **Date:** 2026-05-17, revised 2026-12-25
- **Deciders:** Alan Salazar

## Context

The input of an estimate is a set of typed fields. A description is a fast way to
fill them, but an extraction can be wrong, and a wrong value changes the price
without any visible sign.

## Considered options

1. **Chat**: the model asks, answers and calls the prediction as a tool. The values
   behind an estimate are spread over the conversation.
2. **Form with an optional description**: extracted values fill the form, the user
   corrects them and requests the estimate.

## Decision

Option 2:

```text
description -> extracted fields -> review -> estimate and SHAP -> history
```

The page state is a reducer with explicit states. The description stays on the page
after the extraction, so the user can compare it with the fields. Fields filled by the
parser are marked, inferred ones are marked for review, and edited ones are marked as
such. A field that the user has edited is not overwritten by a later description.

The price and its explanation come only from the regression model. No text about the
price is written by a language model.

## Consequences

- The estimate can be made without a language model by filling the form.
- With few fields, the application first asks for the most informative ones. The user
  can still continue.
- The history stores the confirmed input, so an estimate can be reproduced.

## Links

- [ADR-0010: description parser](./0010-nlp-parsing-strategy.md)
- [ADR-0013: completing omitted fields](./0013-complete-omitted-fields.md)
