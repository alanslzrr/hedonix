# Contributing

## Tools

| Tool | Version |
|---|---|
| Python | 3.14 |
| uv | 0.11 or later |
| Node.js | 22 |
| pnpm | 10.30.3 (`corepack enable`) |
| Docker with Compose | for the complete system |

```bash
uv sync --all-groups
pnpm install
uv run pre-commit install --install-hooks --hook-type pre-commit --hook-type commit-msg
```

On macOS, XGBoost also needs `brew install libomp`.

## Checks

CI runs the same commands on every pull request:

```bash
uv run ruff check
uv run ruff format --check
uv run mypy
uv run pytest

pnpm --dir apps/web test
pnpm --dir apps/web typecheck
pnpm --dir apps/web build
```

After a change in `hedonix_ml.io.Schema` or in the dataset, regenerate the contract of the
web application with `pnpm --dir apps/web generate:contracts`. CI fails if the committed
file is out of date.

After a change in the features, the models or the dataset, train again and commit the
files that change under `models/`, `docs/images/model/` and `demo/`:

```bash
uv run python -m hedonix_ml.training
uv run python -m hedonix_ml.evaluation.partial_input
uv run python ml/scripts/build_model_figures.py
uv run python ml/scripts/export_demo_model.py
```

## Commits and branches

- Work on a short-lived branch from `main` and open a pull request.
- Write commit messages as `type(scope): description`. The accepted types are `feat`,
  `fix`, `refactor`, `perf`, `test`, `build`, `ci`, `docs` and `chore`.
- Keep one responsibility per commit.
- Record a significant technical decision in [`docs/adr`](./docs/adr/README.md).

## Secrets

Never commit a `.env` file. The `.env.example` files list the settings without secret
values, and a pre-commit hook scans the changes with gitleaks.
