# Architecture

## Components

```mermaid
flowchart LR
    browser[Browser]

    subgraph compose[Docker Compose]
        web["web<br/>Next.js, Auth.js"]
        api["api<br/>FastAPI, SHAP"]
        db[("db<br/>PostgreSQL")]
        migrate["migrate<br/>drizzle-kit"]
    end

    model["Language model server<br/>OpenAI-compatible API"]
    ml["ml/<br/>training and evaluation"]
    artifact[/"models/<br/>pipeline and reports"/]

    browser -->|HTTP, session cookie| web
    web -->|description| model
    web -->|fields| api
    web -->|estimates of the user| db
    migrate -->|schema| db
    ml -->|writes| artifact
    artifact -->|copied into the image| api
```

The browser only talks to the web application. The API has no user data and no
database connection.

| Responsibility | Component |
|---|---|
| Pages, session, input form | `apps/web` |
| Extraction of fields from text | `apps/web`, `POST /api/parse` |
| Readiness score and follow-up questions | `apps/web`, `POST /api/estimate/readiness` |
| Prediction history | `apps/web`, through Drizzle |
| Completion of omitted fields, price, SHAP values | `apps/api` |
| Input schema, preprocessing, training, evaluation | `ml/` |

## Estimate from a description

```mermaid
sequenceDiagram
    actor U as User
    participant W as Web application
    participant L as Language model
    participant A as API
    participant P as PostgreSQL

    U->>W: Description
    W->>L: Description and field contract
    L-->>W: JSON
    W->>W: Validate, discard unknown values
    W-->>U: Form with the extracted fields
    U->>W: Review and correct
    W->>W: Readiness score
    opt Score below the threshold
        W-->>U: Up to five questions
        U->>W: Answers, or continue without them
    end
    W->>P: Look up the idempotency key
    W->>A: POST /v1/predict with the stated fields
    A->>A: Complete, predict, explain
    A-->>W: Price, SHAP values, field counts
    W->>P: Insert the estimate
    W-->>U: Price and explanation
```

- The extraction step never starts an estimate. The user does.
- `UNIQUE (user_id, idempotency_key)` makes a repeated request return the stored
  estimate.
- If PostgreSQL is unavailable, the estimate is shown with a warning that it was not
  saved.
- The `x-request-id` header travels from the web application to the API and appears in
  the API logs.

## Inside the API

At startup the API loads the pipeline from `models/`, draws 50 dataset rows as the SHAP
background and prepares the completion step with the dataset. `/readyz` returns an
error until that has finished. For each request:

1. Pydantic validates the fields and rejects unknown names and category codes. The model
   class is generated from [`Schema`](../ml/src/hedonix_ml/io/schema.py).
2. `SimilarHomesCompleter` fills the omitted fields
   ([ADR-0013](./adr/0013-complete-omitted-fields.md)).
3. The scikit-learn pipeline predicts the price.
4. `PipelineSHAPExplainer` returns the features with the largest contributions.

Modules depend on each other in one direction: `api` → `services` → `domain`, with
the model loader and logging in `infra`.

## One input schema

[`Schema`](../ml/src/hedonix_ml/io/schema.py) lists the 79 fields. The API derives its
request model from it at import time, with the category codes of the dataset.
[`generate_house_schema_contract.py`](../apps/web/scripts/generate_house_schema_contract.py)
writes the same contract to the JSON file that the web form and the description parser
use. CI regenerates the file and fails if
it differs from the committed one.

## Stored data

```mermaid
erDiagram
    predictions {
        uuid id PK
        text user_id "e-mail of the demo user"
        jsonb input_jsonb "fields stated by the user"
        text input_source "manual, nlp or mixed"
        jsonb parse_metadata_jsonb
        integer predicted_price_usd_cents
        text model_version
        text api_request_id
        jsonb result_jsonb
        jsonb shap_jsonb
        text idempotency_key
        timestamptz created_at
    }
```

Sessions are signed cookies, so there is no user table
([ADR-0003](./adr/0003-postgresql-prediction-history.md)).

## Not included

- **Prediction intervals.** The API returns a point estimate.
- **Drift monitoring and a model registry.** There is one model, one dataset and no
  continuous source of new sales.
- **Metrics and tracing.** The services write structured logs to standard output.
