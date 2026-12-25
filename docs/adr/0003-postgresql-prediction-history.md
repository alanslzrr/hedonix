# ADR-0003: Store the prediction history in PostgreSQL

- **Status:** accepted
- **Date:** 2026-04-21, revised 2026-12-24
- **Deciders:** Alan Salazar

## Context

A signed-in user can return to earlier estimates. Each one has scalar columns for
listing and filtering (user, date, price) and nested documents that are read as a
whole (input fields, SHAP result, parser metadata). A repeated request must not
create a second row.

## Considered options

1. **SQLite**: no server. The file has to be shared through a volume and accepts
   one writer at a time.
2. **PostgreSQL**: relational columns, `jsonb` documents and unique constraints.
3. **Document database**: natural for the nested parts, weaker for the
   uniqueness rule and for typed queries.

## Decision

Option 2, with one table, `predictions`, defined in
[`schema.ts`](../../apps/web/src/server/db/schema.ts) and migrated with Drizzle.
The application connects through `node-postgres` with a normal connection string,
so any PostgreSQL server works. Docker Compose starts one locally.

Only the web application writes to the database. FastAPI has no user data. Auth.js
uses signed JWT cookies, so no user or session tables are needed.

| Rule | Implementation |
|---|---|
| List a user's predictions by date | Index on `(user_id, created_at desc)` |
| One row per submitted estimate | Unique index on `(user_id, idempotency_key)` with `ON CONFLICT DO NOTHING` |

## Consequences

- When the database is not available, the estimate is still returned and the page
  states that it was not saved.
- `user_id` is the email of the configured user. Several users would need the
  Auth.js adapter tables, not a change to this one.
- The behaviour is tested against a real server when `TEST_DATABASE_URL` is set;
  CI sets it.

## Links

- [ADR-0009: web application](./0009-frontend-stack.md)
- [ADR-0011: assisted appraisal workflow](./0011-assisted-appraisal-frontend.md)
