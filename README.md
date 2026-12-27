# Hedonix

**Explainable house price estimates from a description in plain language.**

[**Live estimate**](https://alanslzrr.github.io/hedonix/) · [Project presentation](https://alansalazar.com/projects/hedonix/1)

Hedonix comes from the need to understand why a home is worth a given price, instead of
receiving only a number. The name refers to
[hedonic pricing](https://en.wikipedia.org/wiki/Hedonic_regression), the economic method that
explains the price of a home by the value of each of its characteristics.

Its main value is to turn a few sentences about a home into an estimate that can be checked
and explained:

- **Less data entry.** The user describes the home in their own words, and a language model
  fills in the form.
- **Control over the data.** The user reviews and corrects every extracted value before the
  estimate.
- **A reason for each price.** The result shows which characteristics raised or lowered the
  estimate, and by how much.
- **Privacy.** With the default configuration, the application, the models and the history stay
  on the user's own computer.

![Estimate with its explanation](docs/images/estimate.png)

## How it works

1. A language model extracts the fields from the description.
2. The user reviews and corrects them, or fills in the form directly.
3. A regression model trained on the Ames Housing data estimates the sale price.
4. The application shows the features that moved the estimate and stores it in the
   history of the user.

The system runs locally with Docker Compose.

**Technologies:** Python, scikit-learn, XGBoost, SHAP, FastAPI, Pydantic, TypeScript, Next.js,
React, Tailwind CSS, Drizzle ORM, PostgreSQL, Ollama, Docker Compose, pytest, Vitest,
GitHub Actions.

## Live estimate

<a href="https://alanslzrr.github.io/hedonix/"><picture><source media="(prefers-color-scheme: dark)" srcset="demo/preview-dark.gif"><img src="demo/preview-light.gif" width="480" alt="Estimated price of a home, drawn in three dimensions, changing with its size, quality and age. Each part shows how much it raises or lowers the price."></picture></a>

[The page](https://alanslzrr.github.io/hedonix/) runs the price model in the browser, without
installation. It shows the effect of each part of the home, how the price changes with a
single field, and the similar sales that complete the omitted fields. A test compares its
prices and SHAP values with those of the API. The description in plain language is only
available in the application.

The home is drawn with [three.js](https://threejs.org), to scale from the fields of the model: the area of each
floor and of the basement, the garage, the porch, the chimney and the type of roof.

## Results

### Price model

Both models use the same preprocessing. The hold-out set has 292 sales that were not
used for training.

| | Ridge | XGBoost (served) |
|---|---:|---:|
| Cross-validation RMSE-log (mean ± SD, 5 folds) | 0.1148 ± 0.0111 | 0.1164 ± 0.0073 |
| Hold-out RMSE-log | 0.1261 | 0.1246 |
| Hold-out mean absolute error | $13,026 | $12,686 |
| Hold-out median absolute error | 5.4% | 5.7% |
| Hold-out R² | 0.924 | 0.928 |

The two models are equivalent: the difference is smaller than the variation between
folds. XGBoost is served because the API already explains it with exact SHAP values, not
because it is more accurate ([ADR-0006](docs/adr/0006-model-selection-xgboost.md)).

![Predicted against actual price for the hold-out sales](docs/images/model/predicted-vs-actual.png)

These errors refer to complete rows. When fields are omitted, the API completes them from
similar homes. With 23 of the 79 fields, the median error is 6.1%, and with 6 fields,
7.9%. The [model card](docs/model-card.md) contains the full evaluation.

### Description parser

Results of `qwen3.5:9b`, a model that runs locally in Ollama, on an Apple M4 Pro:

| | Natural set | Template set |
|---|---:|---:|
| Descriptions | 30 | 120 |
| Fields that the texts state | 317 | 2,760 |
| Recall: stated fields returned with the correct value | 71.3% | 89.9% |
| Accuracy: returned stated fields with the correct value | 97.4% | 99.4% |
| Values returned without being stated | 31 | 513 |
| Failed requests | 0 | 1 |
| Median latency per description | 10.1 s | 12.9 s |
| 95th percentile latency | 14.6 s | 16.3 s |

- **The parser omits important fields.** In the template set, which gives ratings in words
  such as "very good", it omitted the overall quality and the overall condition from
  100 of 120 descriptions each. In the natural set, it omitted the living area from
  11 of 28 descriptions and the full baths from 9 of 26.
- The natural set was written for this repository without dataset codes. Its labels were
  completed after the first results were known.
- The template set is generated from dataset rows and contains most of the dataset codes.
  It measures the copying of values, not the understanding of free text.

The [evaluation](ml/evals/nlp_parser/README.md) contains the labelling rule, the metrics, the
comparison of sampling settings and the earlier runs.

## Architecture

```mermaid
flowchart LR
    browser[Browser] --> web["Web application<br/>Next.js"]
    web -->|description| model["Language model<br/>OpenAI-compatible API"]
    web -->|fields| api["Inference API<br/>FastAPI, XGBoost, SHAP"]
    web -->|history| db[(PostgreSQL)]
    ml["Training pipeline<br/>scikit-learn"] -->|model file| api
```

[`docs/architecture.md`](docs/architecture.md) describes the request flow, the shared
input schema and the stored data. The decisions are recorded in
[`docs/adr`](docs/adr/README.md).

## Workflow

**Review.** The extracted fields are marked in the form. The user can change any of them.
In this example, the parser returned the 18 stated fields correctly. The results above show
how often it does not.

![Form with the fields extracted from a description](docs/images/review.png)

**History.** Each estimate is stored with its input and explanation.

![List of stored estimates](docs/images/history.png)

![Stored estimate with its explanation and input](docs/images/history-detail.png)

## Quick start

Requirements: Docker with Compose and a language model server for the description parser.
The images need about 4 GB of disk space, and the default model `qwen3.5:9b` is a download
of 6.6 to 7.6 GB, depending on the platform. The form, the estimate and the history work
without a language model.

1. Create the configuration and build the images.

   ```bash
   cp .env.example .env
   docker compose build
   ```

2. Add the demo user's secret and password hash to `.env`. Replace the password with your
   own, of at least 8 characters.

   ```bash
   docker compose run --rm --no-deps -T migrate \
     node scripts/create-demo-credentials.mjs 'your-password' >> .env
   ```

3. Start a language model. The default configuration expects
   [Ollama](https://ollama.com) on the host:

   ```bash
   ollama pull qwen3.5:9b
   ```

   On Linux, Ollama listens on `127.0.0.1`, which containers cannot reach. Let its service
   listen on the address of the Docker bridge, usually `172.17.0.1`:

   ```bash
   sudo mkdir -p /etc/systemd/system/ollama.service.d
   printf '[Service]\nEnvironment="OLLAMA_HOST=172.17.0.1"\n' |
     sudo tee /etc/systemd/system/ollama.service.d/host.conf
   sudo systemctl daemon-reload && sudo systemctl restart ollama
   ```

   Without systemd, start it with `OLLAMA_HOST=172.17.0.1 ollama serve`. The `ollama`
   command then needs the same variable. A firewall may also have to accept port 11434
   from the Docker networks. Docker Desktop needs no change. For a server at another
   address, set `HEDONIX_LLM_BASE_URL` in `.env`.

4. Start the system. Migrations run before the web application starts.

   ```bash
   docker compose up -d --wait
   ```

5. Open <http://localhost:3100> and sign in as `demo@hedonix.local` with your password. The
   API documentation is at <http://localhost:8100/docs>.

`docker compose down` stops the system. Adding `-v` also deletes the history.

## Configuration

The root `.env` file configures Docker Compose. [`.env.example`](.env.example) lists every
setting. The most relevant are:

| Setting | Purpose | Value in `.env.example` |
|---|---|---|
| `HEDONIX_LLM_BASE_URL` | Endpoint that implements the OpenAI Chat Completions API. Empty: OpenAI API | Ollama on the host |
| `HEDONIX_NLP_MODEL` | Model name | `qwen3.5:9b` |
| `HEDONIX_LLM_REASONING_EFFORT` | Reasoning effort sent to the model. Empty: not sent | `none` |
| `HEDONIX_NLP_TEMPERATURE`, `HEDONIX_NLP_PRESENCE_PENALTY` | Sampling settings. Empty: not sent, for providers that reject them | `0`, `0` |
| `HEDONIX_LLM_API_KEY` | Key for the custom endpoint, if it needs one | empty |
| `OPENAI_API_KEY` | Key for the OpenAI API. Never sent to a custom endpoint | empty |
| `HEDONIX_NLP_TIMEOUT_MS` | Time limit for one description | `120000` |
| `HEDONIX_AUTH_EMAIL` | E-mail of the demo user | `demo@hedonix.local` |
| `WEB_PORT`, `API_PORT`, `POSTGRES_PORT` | Ports on the loopback interface | `3100`, `8100`, `5460` |

Development without containers is described in [`apps/web`](apps/web/README.md),
[`apps/api`](apps/api/README.md) and [`ml`](ml/README.md).

## Project structure

```
apps/api/            FastAPI inference service
apps/web/            Next.js application and database migrations
ml/                  training pipeline, evaluation, notebooks
models/              trained pipeline, metadata and evaluation reports
data/                dataset and field descriptions
demo/                live estimate, published with GitHub Pages
docs/                architecture, model card, decisions, exploratory analysis
docker-compose.yml   PostgreSQL, migrations, API and web application
```

## Testing

```bash
uv sync --all-groups && pnpm install

uv run ruff check && uv run ruff format --check && uv run mypy
uv run pytest

pnpm --dir apps/web test
pnpm --dir apps/web typecheck
pnpm --dir apps/web build
```

CI runs these commands, the repository tests on a PostgreSQL server and a check that the
web form matches the Python schema. The parser evaluation needs a language model and is
run by hand. To train the model again, see
[`CONTRIBUTING.md`](CONTRIBUTING.md#checks).

## Limitations

- The data covers one city from 2006 to 2010. The estimates have no use as appraisals.
- The estimate has no interval, and homes below $100,000 are overestimated by 14% in the
  median.
- The XGBoost hyperparameters come from a public notebook that used the complete
  dataset, so its hold-out results may be slightly optimistic.
- SHAP values describe the model, not the causes of a price. They also cover the fields
  that the system completed.
- The parser omits stated fields, among them the overall quality and the living area, and
  can fill in fields that the description does not state. The review step exists for that
  reason, and the estimate is only as good as the fields that the user confirms.
- There is one demo user. The API has no authentication, and the default database
  password is public, so the ports must not be exposed on a network.

## Licence and data

The code is available under the [Apache License 2.0](LICENSE.txt).

The dataset is Ames Housing, compiled by Dean De Cock, in the version distributed for the
Kaggle competition [House Prices: Advanced Regression
Techniques](https://www.kaggle.com/competitions/house-prices-advanced-regression-techniques).
See [`data/README.md`](data/README.md).

> De Cock, D. (2011). Ames, Iowa: Alternative to the Boston Housing Data as an End of
> Semester Regression Project. *Journal of Statistics Education*, 19(3).
> <https://jse.amstat.org/v19n3/decock.pdf>
