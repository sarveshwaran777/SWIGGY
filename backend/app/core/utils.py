from datetime import date, datetime, time, timedelta, timezone
from app.core.config import settings


def ensure_utc(dt: datetime | None) -> datetime | None:
    """Attach UTC tzinfo to naive datetimes read from SQLite, or convert aware datetimes to UTC."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def iso_utc(dt: datetime | None) -> str | None:
    """Serialize a datetime as an explicit UTC ISO-8601 string so browsers convert to local time."""
    d = ensure_utc(dt)
    return d.isoformat() if d is not None else None


def local_day_utc_bounds(day: date | None = None) -> tuple[datetime, datetime]:
    """Return [start, end) UTC bounds corresponding to the local calendar day."""
    local_tz = datetime.now().astimezone().tzinfo or timezone.utc
    target = day or datetime.now(local_tz).date()
    start_local = datetime.combine(target, time.min, tzinfo=local_tz)
    end_local = start_local + timedelta(days=1)
    start_utc = start_local.astimezone(timezone.utc)
    end_utc = end_local.astimezone(timezone.utc)
    if settings.database_url.startswith("sqlite"):
        return start_utc.replace(tzinfo=None), end_utc.replace(tzinfo=None)
    return start_utc, end_utc
