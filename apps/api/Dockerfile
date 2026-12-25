# syntax=docker/dockerfile:1.10
#
# Inference API. Build context: repository root.
#
#   builder  resolves the locked runtime dependencies with uv
#   runtime  virtual environment, package sources, trained artifact and dataset
#
# The artifact and the dataset are part of the image, so a container needs no
# volume to serve predictions. The dataset is read at startup to draw the SHAP
# background sample. Rebuild the image after retraining.

ARG PYTHON_VERSION=3.14
ARG UV_VERSION=0.11.13

FROM ghcr.io/astral-sh/uv:${UV_VERSION} AS uv

FROM python:${PYTHON_VERSION}-slim AS builder

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never

COPY --from=uv /uv /usr/local/bin/uv

WORKDIR /repo

# Dependencies first: this layer is reused until a manifest changes.
COPY pyproject.toml uv.lock ./
COPY ml/pyproject.toml ml/
COPY apps/api/pyproject.toml apps/api/
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-install-workspace --no-dev --package hedonix-api

COPY ml/src ml/src
COPY ml/README.md ml/README.md
COPY apps/api/src apps/api/src
COPY apps/api/README.md apps/api/README.md
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --package hedonix-api

FROM python:${PYTHON_VERSION}-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/repo/.venv/bin:${PATH}" \
    HEDONIX_API_REPO_ROOT=/repo \
    HEDONIX_API_LOG_FORMAT=json

# libgomp1 is the OpenMP runtime that XGBoost loads.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --uid 1001 app

WORKDIR /repo

# The workspace packages are installed as editable, so the sources travel with
# the virtual environment.
COPY --from=builder /repo/.venv .venv
COPY --from=builder /repo/ml ml
COPY --from=builder /repo/apps/api apps/api
COPY models/hedonix-pipeline.joblib models/model_metadata.json models/
COPY data/raw/house_prices.csv data/raw/

USER app

EXPOSE 8000

HEALTHCHECK --interval=10s --timeout=5s --start-period=60s --retries=6 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/readyz')"]

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
