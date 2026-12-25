# `hedonix-web`

Next.js application: sign-in, description parser, field review, estimate and history.
The reasons for the stack and the workflow are in
[ADR-0009](../../docs/adr/0009-frontend-stack.md) and
[ADR-0011](../../docs/adr/0011-assisted-appraisal-frontend.md).

| Route | Purpose |
|---|---|
| `/` | Estimate workspace |
| `/login` | Sign-in of the demo user |
| `/history`, `/history/[id]` | Estimates of the signed-in user |
| `POST /api/parse` | Extract fields from a description |
| `POST /api/estimate/readiness` | Score the input and select follow-up questions |
| `POST /api/predict` | Call the API and store the estimate |

Every route except `/login` needs a session.

## Development

Start PostgreSQL and the API first
(`docker compose up -d db api` from the repository root), then:

```bash
pnpm install
cp apps/web/.env.example apps/web/.env     # and complete it as described in the file
pnpm --dir apps/web db:migrate
pnpm --dir apps/web dev
```

| Command | Purpose |
|---|---|
| `pnpm --dir apps/web test` | Unit tests and tests of the estimate page |
| `pnpm --dir apps/web typecheck` | Type check |
| `pnpm --dir apps/web build` | Production build |
| `pnpm --dir apps/web generate:contracts` | Regenerate the input contract from the Python schema |
| `pnpm --dir apps/web db:generate` | Create a migration after a change in `src/server/db/schema.ts` |

Set `TEST_DATABASE_URL` to an empty database to include the repository tests that need
PostgreSQL.

## Language model

The parser and the optional rewording of questions call the OpenAI Chat Completions API.
`HEDONIX_LLM_BASE_URL` selects any compatible server; without it, the OpenAI API is used
with `OPENAI_API_KEY`. That key is never sent to a custom endpoint. The available
settings are listed in [`.env.example`](./.env.example).
