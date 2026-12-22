# CampusPass

**Your Campus Food. Your Choice.**

CampusPass is a student-first campus food management, discovery, ordering, feedback, and commerce ecosystem for Indian colleges. It connects students, campus food vendors, college administrators, and an optional Swiggy integration boundary in one platform.

## What's included

- **Web app (Next.js + React + TypeScript + Tailwind)**: student, vendor, and admin portals.
- **Backend (FastAPI + SQLAlchemy + JWT)**: REST APIs, role-based access, campus scoping.
- **Database**: SQLite for local dev by default; PostgreSQL-ready via `DATABASE_URL`.
- **Mobile**: Expo React Native starter scaffold (`mobile/`).
- **Core modules**:
  - FoodVoice (feedback with anonymous option, vendor/admin response/status)
  - MenuVote (polls, voting, admin create/close/approve)
  - SmartQueue (menu, cart/order placement, pickup slots, token verification, status transitions, 50% student cancellation policy)
  - Vendor dashboard (menu CRUD + **food photo uploads**, professional order management, slots, feedback, analytics)
  - Admin dashboard (analytics, vendor approval, students, polls, feedback moderation, orders, audit logs)
  - BudgetBite (budget-based discovery)
  - MenuFlex (weekly menu view generated from campus menus)
  - GroupBite (group creation/join/items/checkout into a campus order)
  - Notifications (in-app)
  - Swiggy integration boundary (safe mock mode by default; real MCP hookup points)

## Repo structure

```text
backend/    FastAPI app, models, API routes, seed script, uploads, tests
web/        Next.js web app (student/vendor/admin)
mobile/     Expo React Native scaffold
docs/       Notes
```

## Quick start (local)

### 1) Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
python seed.py
uvicorn app.main:app --reload --port 8000
```

- API: http://localhost:8000
- Docs: http://localhost:8000/docs
- Health: http://localhost:8000/health
- Uploaded images: http://localhost:8000/uploads/seed/...

### 2) Web

```powershell
cd web
npm install
copy .env.example .env.local
npm run dev
```

- Web: http://localhost:3000

## Demo accounts (after `python seed.py`)

- Admin: `admin@campuspass.demo` / `admin123`
- Student: `student1@campuspass.demo` / `student123`
- Vendor: `vendor1@campuspass.demo` / `vendor123`

## Student account requirements

Student registration requires **full name, email, phone number, institute name, college and campus** (validated on both client and server). Use **Create one** on the login page; the institute name auto-fills from the selected college and stays editable.

## Food images

- Every seeded menu item and vendor has a local image served from `backend/uploads/seed/` via `/uploads/...`.
- Vendors upload or replace item photos (JPG/PNG/WEBP, max 3 MB) from **Vendor → Menu**: `POST /api/v1/vendor/menu-items/{id}/image` (multipart field `file`). New items require a photo in the UI.
- Uploads are stored in `backend/uploads/` and served by FastAPI at `/uploads/<file>`.

## Order system & cancellation policy

- Orders carry a human-readable `order_number` (`CP-YYMMDD-XXXXXX`), pickup token, pickup slot, notes, payment status, and timestamped lifecycle (`placed → accepted → preparing → ready → completed`, or `cancelled`/`rejected`).
- **Student cancellation** (allowed while `placed` or `accepted`): a **50% cancellation fee** of the order total is recorded (`cancellation_fee_paise = round(total_paise * 0.5)`, `cancelled_by="student"`, `payment_status="cancellation_fee_due"`), stock and slot capacity are restored, and the student is notified.
- **Vendor rejection/cancellation**: no fee (`cancelled_by="vendor"`, `payment_status="not_charged"`).
- Vendor **Order Management** (`/vendor/orders`) shows live counts (active / new / ready / today's completed revenue), status filters, customer name & phone, itemised totals, notes, pickup slots, 50%-fee-due badges, and pickup-token verification. Auto-refreshes every 20 seconds.
- Student order tracking (`/orders/[id]`) shows a timestamped progress timeline, a 50% fee preview before cancelling, and the final fee status after cancellation.

## Key flows to test

1. **Student**: register with phone + institute → browse vendors → open a vendor → add items → select pickup slot → place order → view order number / token / tracking. Cancel an order → 50% fee is shown and recorded.
2. **Vendor**: log in → add a menu item with a photo or use "Change photo" on any item → accept → preparing → ready → enter pickup token to verify pickup.
3. **Admin**: log in → approve vendors → create poll → moderate feedback → view analytics/audit logs.
4. **GroupBite**: student creates group → shares code → members join/add items → leader checks out.
5. **Swiggy**: student opens Swiggy page → connect (mock) → discover tools → search restaurants.

## Swiggy MCP integration (safe by default)

The backend includes `/api/v1/swiggy/*` endpoints.

- **Mock mode (default):** `SWIGGY_MOCK_MODE=true`. No live Swiggy data is used. Connect/discover/search return clearly labelled mock results and mock orders are stored locally.
- **Real mode (requires setup):** set `SWIGGY_MOCK_MODE=false` and configure server-side OAuth/MCP credentials (`SWIGGY_CLIENT_ID`, `SWIGGY_CLIENT_SECRET`, redirect URI). Credentials stay server-side; production OAuth 2.1 PKCE + runtime tool discovery against the Swiggy MCP server must be completed with valid credentials/access.

Do not hardcode tokens. Do not expose Swiggy credentials in frontend code.

## Configuration

See `backend/.env.example`.

Important settings:

- `DATABASE_URL` – SQLite default; set PostgreSQL URL for production.
- `SECRET_KEY` – change in production.
- `CORS_ORIGINS` – web origins.
- `SWIGGY_MOCK_MODE` – keep `true` for local demo.

## Database & migrations

For local dev, the app auto-creates tables and `seed.py` loads demo data.

For production/PostgreSQL, use Alembic (scaffold to be generated) or let SQLAlchemy create tables, then run `python seed.py` for demo data.

## Tests

```powershell
cd backend
python -m pytest -q
```

Covered: health, login/me, student registration requirements (phone + institute), 50% student cancellation fee, no-fee vendor rejection, vendor image upload + validation.

## Docker (local dev)

```powershell
docker compose up --build
```

Starts Postgres + backend + web (see `docker-compose.yml`).

## Security notes

- Passwords hashed with bcrypt.
- JWT access/refresh tokens.
- Role checks on API routes.
- Campus-scoped queries for campus resources.
- Anonymous feedback hides user identity in API responses.
- Order placement uses transactional stock/slot checks (row locking on Postgres).
- Image uploads are validated by MIME type and size (JPG/PNG/WEBP, max 3 MB) and stored server-side.
- Student cancellations incur a server-enforced 50% fee; clients cannot set or waive it.
- Swiggy tokens/credentials intended server-side only.

## Deployment

- **Web**: Vercel (set `NEXT_PUBLIC_API_BASE` to deployed API).
- **API**: Render/Railway/AWS (set env vars, use Postgres).
- **DB**: managed PostgreSQL.
- **Mobile**: Expo EAS.

## Known MVP limitations / next steps

- Payment gateway integration (campus wallet/UPI) is not implemented; the 50% cancellation fee is recorded as an amount due (`cancellation_fee_due`) for settlement at pickup/wallet stage; pickup payment is assumed.
- Real Swiggy OAuth 2.1 PKCE + live MCP tool discovery requires Swiggy credentials/access.
- Push/email notifications require provider keys (in-app notifications implemented).
- Add Alembic migration history, richer admin policy screens, file uploads beyond menu images, and CI.
- Mobile app is an Expo starter scaffold; web portal is the functional MVP.

## License

Proprietary / project use as defined by the owner.
