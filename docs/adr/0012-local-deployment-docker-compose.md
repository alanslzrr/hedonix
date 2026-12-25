# ADR-0012: Run the system locally with Docker Compose

- **Status:** accepted
- **Date:** 2026-12-24
- **Deciders:** Alan Salazar

## Context

The system needs PostgreSQL, a migration step, the API and the web application. It has no
permanent users, so the running cost of a hosted service is not justified. The supported
way to run the system must not depend on a cloud account.

## Considered options

1. **Managed containers and a managed database** in the cloud.
2. **Docker Compose** on the user's machine.
3. **Start every process by hand** with `uv` and `pnpm`.

## Decision

Option 2 is the documented path. Option 3 remains available for development.

[`docker-compose.yml`](../../docker-compose.yml) defines four services:

| Service | Starts when | Healthy when |
|---|---|---|
| `db` | immediately | `pg_isready` succeeds |
| `migrate` | `db` is healthy | it exits after applying the migrations |
| `api` | immediately | `/readyz` reports a loaded model |
| `web` | `migrate` has finished and `api` is healthy | the login page answers |

The API image contains the model and the dataset, so it needs no volume. Rebuild it
after a retraining.

## Consequences

- Ports are published on the loopback interface only. Exposing the system on a
  network needs TLS, a different database password and authentication for the API.
- The language model runs outside Compose. The containers reach a server on the host
  through `host.docker.internal`.
- Prediction history is stored in a Docker volume. `docker compose down -v` deletes
  it.

## Links

- [ADR-0003: prediction history](./0003-postgresql-prediction-history.md)
- [ADR-0008: inference service](./0008-api-framework-fastapi.md)
