# CampusPass Backend (FastAPI)

## Setup

`powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
python seed.py
uvicorn app.main:app --reload --port 8000
`

API: http://localhost:8000
Docs: http://localhost:8000/docs
Health: http://localhost:8000/health

## Demo accounts (after seeding)
- Admin: dmin@campuspass.demo / dmin123
- Student: student1@campuspass.demo / student123
- Vendor: endor1@campuspass.demo / endor123

## Notes
- Uses SQLite by default for local dev (campuspass.db). Set DATABASE_URL for PostgreSQL.
- Swiggy integration runs in **mock mode** by default (SWIGGY_MOCK_MODE=true). No live Swiggy data is used in mock mode.
