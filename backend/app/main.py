from pathlib import Path
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from app.core.config import settings
from app.db.session import Base, SessionLocal, engine
from app.models.core import College
from app.api.v1 import auth, campus, vendors, orders, feedback, polls, groups, vendor_portal, admin, swiggy, notifications

try:
    from seed import seed
except ModuleNotFoundError:
    from backend.seed import seed

# Create tables for dev (Alembic also provided; this ensures quick start)
Base.metadata.create_all(bind=engine)
with SessionLocal() as _db:
    if not _db.query(College).first():
        seed()

UPLOAD_DIR = Path(__file__).resolve().parents[1] / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(title=settings.app_name, debug=settings.debug)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list or ["*"],
    allow_origin_regex=r"https://.*--splendid-caramel-941d90\.netlify\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")

app.include_router(auth.router, prefix="/api/v1/auth", tags=["auth"])
app.include_router(campus.router, prefix="/api/v1", tags=["campus"])
app.include_router(vendors.router, prefix="/api/v1", tags=["vendors"])
app.include_router(orders.router, prefix="/api/v1", tags=["orders"])
app.include_router(feedback.router, prefix="/api/v1", tags=["feedback"])
app.include_router(polls.router, prefix="/api/v1", tags=["polls"])
app.include_router(groups.router, prefix="/api/v1", tags=["groups"])
app.include_router(vendor_portal.router, prefix="/api/v1/vendor", tags=["vendor"])
app.include_router(admin.router, prefix="/api/v1/admin", tags=["admin"])
app.include_router(swiggy.router, prefix="/api/v1/swiggy", tags=["swiggy"])
app.include_router(notifications.router, prefix="/api/v1", tags=["notifications"])


@app.get("/health")
def health():
    return {"status": "ok", "service": settings.app_name}
