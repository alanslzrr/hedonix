"""Liveness + readiness probes.

Liveness checks "is the process up?" and never depends on the model
being loaded. Readiness checks "can the process serve traffic?", which
does require a loaded model: it answers 503 until the artifact is
available, so container health checks can rely on the status code.
"""

from __future__ import annotations

from fastapi import APIRouter, Request, Response, status

from app.api.dtos import HealthResponse, ReadyResponse

router = APIRouter(tags=["meta"])


@router.get("/healthz", response_model=HealthResponse, summary="Liveness probe")
def liveness() -> HealthResponse:
    return HealthResponse()


@router.get("/readyz", response_model=ReadyResponse, summary="Readiness probe")
def readiness(request: Request, response: Response) -> ReadyResponse:
    loaded = getattr(request.app.state, "loaded_model", None) is not None
    if not loaded:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return ReadyResponse(
        status="ready" if loaded else "not-ready",
        model_loaded=loaded,
    )
