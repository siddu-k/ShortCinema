from pathlib import Path
from datetime import datetime, timezone
import socket

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
import psutil
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database.database import Base, engine
from app.models.movie import Movie
from app.models.user import User
from app.routes.auth_routes import ensure_default_user
from app.routes.auth_routes import router as auth_router
from app.routes.movie_routes import router as movie_router

app = FastAPI(title="ShortCinemas API", version="1.0.0")
APP_START_TIME = datetime.now(timezone.utc)

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
UPLOADS_DIR = BASE_DIR / "uploads"
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)

app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
app.mount("/uploads", StaticFiles(directory=UPLOADS_DIR), name="uploads")

app.include_router(auth_router)
app.include_router(movie_router)

# Create tables at startup for Phase 2 without migrations.
Base.metadata.create_all(bind=engine)

# Apply lightweight schema patch for existing databases without migrations.
with engine.begin() as connection:
    connection.execute(text("ALTER TABLE movies ADD COLUMN IF NOT EXISTS video_filename VARCHAR(300)"))

with Session(bind=engine) as db:
    ensure_default_user(db)


@app.get("/")
def root() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/login")
def login_page() -> FileResponse:
    return FileResponse(STATIC_DIR / "login.html")


@app.get("/register")
def register_page() -> FileResponse:
    return FileResponse(STATIC_DIR / "register.html")


@app.get("/dashboard")
def dashboard_page() -> FileResponse:
    return FileResponse(STATIC_DIR / "dashboard.html")


@app.get("/monitor")
def monitor_page() -> FileResponse:
    return FileResponse(STATIC_DIR / "monitor.html")


@app.get("/health")
def health_check() -> dict[str, str]:
    return {
        "message": "ShortCinemas API is running",
        "instance": socket.gethostname(),
    }


@app.get("/metrics/system")
def system_metrics() -> dict[str, float | str]:
    uptime_seconds = (datetime.now(timezone.utc) - APP_START_TIME).total_seconds()
    return {
        "instance": socket.gethostname(),
        "cpu_percent": round(psutil.cpu_percent(interval=0.05), 2),
        "memory_percent": round(psutil.virtual_memory().percent, 2),
        "uptime_seconds": round(uptime_seconds, 2),
    }
