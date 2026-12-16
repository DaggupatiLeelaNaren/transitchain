from fastapi import FastAPI
import hmac

from fastapi import Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from app.api.routes import router
from app.core.config import settings

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="Multimodal Journey Optimization Engine for TransitChain"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def require_optimizer_key(request: Request, call_next):
    # Keep liveness probes public; protect metrics, graph validation, and journey search.
    if request.url.path not in ("/health", "/api/v1/health"):
        expected = settings.OPTIMIZATION_SERVICE_KEY
        supplied = request.headers.get("x-optimizer-key", "")
        if not expected:
            return JSONResponse(
                status_code=503,
                content={"detail": "Optimizer API key is not configured."},
            )
        if not supplied or not hmac.compare_digest(supplied, expected):
            return JSONResponse(
                status_code=401,
                content={"detail": "Unauthorized optimizer request."},
            )
    return await call_next(request)

app.include_router(router, prefix=settings.API_V1_PREFIX)
app.include_router(router, prefix="")  # also serve /health at root

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host=settings.HOST, port=settings.PORT, reload=True)
