# FixFlow AI

FixFlow AI is a college appliance repair coordination project for customers, technicians, and administrators. The project is being built in named stages; the shared requirements and design are in [PROJECT.md](./PROJECT.md).

## Stage 1 — Homepage

Responsive homepage based on the provided FixFlow design reference. Uses reusable React components, local image placeholders, Tailwind brand tokens, and reduced-motion-aware animation. See [frontend/README.md](./frontend/README.md).

## Stage 2 — Frontend authentication and workspaces

Added JWT-based frontend authentication, customer and technician registration, frontend role-gated workspaces, admin UI, and customer request entry. The backend built for Stage 3 now provides the API those screens call. Public registration creates customers and pending technicians; admin accounts are provisioned from backend environment variables.

## Stage 3 — Repair workflow

Added a FastAPI/SQLAlchemy/SQLite backend and a five-step washing-machine request form; area-matched approved-technician selection; private, validated photo uploads; owner-only customer detail access; technician request acceptance/decline and status progression; appointment proposals; status history; and a repair record required to complete work. Backend authorization is independently enforced for owners, technicians, and admins.

## Stage 4 — Machine-learning assistance

Added a trained TF-IDF + LogisticRegression symptom suggestion model, a MobileNetV2 image-classification training pipeline, similarity search over real completed repair records, and owner/eligible-technician-protected analysis endpoints persisted in `ai_analyses`. Customer analysis keeps observed request details, image output, safe checks, and the required disclaimer; model symptom suggestions and anonymized similar completed cases are technician-only. Missing model files are reported as unavailable; no synthetic appliance photos or repair cases are used as runtime predictions.

## Core flow — location, technician search, and messaging

Added technician/customer location profiles, Tamil Nadu district/town coordinate data for place selection, haversine-sorted approved-technician search with service-radius checks and real completed-job counts, participant-only conversations/messages, request-summary messages, appointment proposals, and contact detail privacy until technician acceptance. Technician-only symptom suggestions and similar cases are enforced by the API. The district coordinates are approximate and must be double-checked before production use. See [backend/README.md](./backend/README.md) for routes and test steps.

Existing conversations now support sender-only text edits and delete-for-everyone within a configurable window, per-participant message hiding and chat clearing, replies, forwarding (including a separately stored copy of authorized media), reactions, text search, delivery/read receipts with a per-user read-receipt preference, typing indicators, and per-user mute/pin/archive settings. New tables are created additively and existing message tables gain nullable columns at API startup; existing messages and attachments are preserved. Set `FIXFLOW_MESSAGE_ACTION_WINDOW_MINUTES` in `backend/.env` to change the default 15-minute edit/delete-for-everyone window. Typing status expires after six seconds and is refreshed by API polling.

The symptom model is trained on 400 generated example sentences; its group-held-out 80/20 split yielded **97.5% accuracy on 80 synthetic test sentences**, not evidence of real-world performance. Image training requires real, rights-cleared photos in the five documented class folders; none were supplied, so image predictions remain explicitly unavailable. See [backend/ml_training/README.md](./backend/ml_training/README.md) for dataset sourcing and training commands.

## Stage 5 — Catalogue and administration

Added an admin-managed spare-parts catalogue, catalogue/model compatibility labels, technician part selection persisted with repair records, admin repair-request listing, account deactivation/reactivation, loading skeletons, and visible error/not-found pages. Added dedicated backend tests for authentication, role access, request creation, catalogue operations, and a complete customer-technician-admin repair flow.

Added Playwright browser coverage for the customer request/AI flow, technician catalogue-part completion, and admin management. Mobile checks cover the homepage, authentication and registration, all primary customer/technician/admin pages, and the not-found page; browser console errors are also checked. Browser tests require a disposable SQLite database and a test administrator configured with environment variables; setup is documented in [frontend/README.md](./frontend/README.md).

### Start locally (Windows PowerShell)

To view the homepage only, start the frontend and open `http://localhost:5173`:

```powershell
cd "D:\Fix AI\frontend"
npm install
npm run dev
```

For the complete working app, use the backend and frontend terminals below.

#### First-time setup

```powershell
cd "D:\Fix AI\backend"
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(48))"
notepad .env
```

Copy the locally generated value into `SECRET_KEY`. Set `ADMIN_EMAIL` and a private `ADMIN_PASSWORD` of at least 12 characters in `backend/.env`; the administrator is created on API startup. Never commit `.env` files.

```powershell
cd "D:\Fix AI\frontend"
npm install
Copy-Item .env.example .env
```

Configure `VITE_API_BASE_URL=http://127.0.0.1:8000` in `frontend/.env`.
To enable password recovery, configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, and `FRONTEND_URL` in `backend/.env`; see [backend/README.md](./backend/README.md). Without SMTP settings, sign-in and registration still work, but reset email requests show a setup error.

#### Run the application

Terminal 1 — backend API:

```powershell
cd "D:\Fix AI\backend"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

Terminal 2 — frontend website:

```powershell
cd "D:\Fix AI\frontend"
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`). Sign in using the admin credentials you configured, or register a customer account. Technician accounts require admin approval.

### Test accounts

No sample account passwords or customer records are committed. Register a customer at `/register` and a technician at `/register-technician`; the technician requires admin approval. Create the local administrator through `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the ignored backend `.env`, then sign in at `/login`. For isolated test accounts, use:

```powershell
cd "D:\Fix AI\backend"
.\.venv\Scripts\python.exe -m pytest tests -q
```

The test suite creates accounts and records in an in-memory SQLite database and does not use or alter the local application database.

### Screenshot checklist

Capture these locally after signing in with your own test accounts; no real user data should appear in screenshots:

- `screenshots/home-desktop.png` and `screenshots/home-mobile.png` — homepage at desktop and mobile widths.
- `screenshots/customer-repair-wizard.png` — customer request form/progress steps.
- `screenshots/customer-ai-analysis.png` — observed information, model output, safe checks, disclaimer.
- `screenshots/technician-parts-search.png` — search results and compatibility labels (use catalogue test data).
- `screenshots/admin-management.png` — pending technician, all requests/users, parts form.

Screenshots are a capture checklist, not pre-filled or fabricated images.

### Validate

```powershell
cd "D:\Fix AI\backend"
.\.venv\Scripts\python.exe -m pytest tests -q
.\.venv\Scripts\python.exe -m ml_training.train_symptoms
.\.venv\Scripts\python.exe -m ml_training.train_image
cd "D:\Fix AI\frontend"
npm run build
npm run lint
```

For browser-level end-to-end tests, follow the isolated-server setup in [frontend/README.md](./frontend/README.md), then run `npm run test:e2e` from `frontend/`.

The backend tests use isolated in-memory SQLite storage, including a complete account-to-repair-record flow. With no image photos in the class folders, image training reports missing data and skips model creation. For detailed setup, test, and training steps, see [backend/README.md](./backend/README.md) and [backend/ml_training/README.md](./backend/ml_training/README.md).
# FixFlow AI

FixFlow AI is a college appliance repair coordination project for customers, technicians, and administrators. The project is being built in named stages; the shared requirements and design are in [PROJECT.md](./PROJECT.md).

## Stage 1 — Homepage

Responsive homepage based on the provided FixFlow design reference. Uses reusable React components, local image placeholders, Tailwind brand tokens, and reduced-motion-aware animation. See [frontend/README.md](./frontend/README.md).

## Stage 2 — Frontend authentication and workspaces

Added JWT-based frontend authentication, customer and technician registration, frontend role-gated workspaces, admin UI, and customer request entry. The backend built for Stage 3 now provides the API those screens call. Public registration creates customers and pending technicians; admin accounts are provisioned from backend environment variables.

## Stage 3 — Repair workflow

Added a FastAPI/SQLAlchemy/SQLite backend and a five-step washing-machine request form; area-matched approved-technician selection; private, validated photo uploads; owner-only customer detail access; technician request acceptance/decline and status progression; appointment proposals; status history; and a repair record required to complete work. Backend authorization is independently enforced for owners, technicians, and admins.

## Stage 4 — Machine-learning assistance

Added a trained TF-IDF + LogisticRegression symptom suggestion model, a MobileNetV2 image-classification training pipeline, similarity search over real completed repair records, and owner/eligible-technician-protected analysis endpoints persisted in `ai_analyses`. Customer analysis keeps observed request details, image output, safe checks, and the required disclaimer; model symptom suggestions and anonymized similar completed cases are technician-only. Missing model files are reported as unavailable; no synthetic appliance photos or repair cases are used as runtime predictions.

## Core flow — location, technician search, and messaging

Added technician/customer location profiles, Tamil Nadu district/town coordinate data for place selection, haversine-sorted approved-technician search with service-radius checks and real completed-job counts, participant-only conversations/messages, request-summary messages, appointment proposals, and contact detail privacy until technician acceptance. Technician-only symptom suggestions and similar cases are enforced by the API. The district coordinates are approximate and must be double-checked before production use. See [backend/README.md](./backend/README.md) for routes and test steps.

Existing conversations now support sender-only text edits and delete-for-everyone within a configurable window, per-participant message hiding and chat clearing, replies, forwarding (including a separately stored copy of authorized media), reactions, text search, delivery/read receipts with a per-user read-receipt preference, typing indicators, and per-user mute/pin/archive settings. New tables are created additively and existing message tables gain nullable columns at API startup; existing messages and attachments are preserved. Set `FIXFLOW_MESSAGE_ACTION_WINDOW_MINUTES` in `backend/.env` to change the default 15-minute edit/delete-for-everyone window. Typing status expires after six seconds and is refreshed by API polling.

The symptom model is trained on 400 generated example sentences; its group-held-out 80/20 split yielded **97.5% accuracy on 80 synthetic test sentences**, not evidence of real-world performance. Image training requires real, rights-cleared photos in the five documented class folders; none were supplied, so image predictions remain explicitly unavailable. See [backend/ml_training/README.md](./backend/ml_training/README.md) for dataset sourcing and training commands.

## Stage 5 — Catalogue and administration

Added an admin-managed spare-parts catalogue, catalogue/model compatibility labels, technician part selection persisted with repair records, admin repair-request listing, account deactivation/reactivation, loading skeletons, and visible error/not-found pages. Added dedicated backend tests for authentication, role access, request creation, catalogue operations, and a complete customer-technician-admin repair flow.

Added Playwright browser coverage for the customer request/AI flow, technician catalogue-part completion, and admin management. Mobile checks cover the homepage, authentication and registration, all primary customer/technician/admin pages, and the not-found page; browser console errors are also checked. Browser tests require a disposable SQLite database and a test administrator configured with environment variables; setup is documented in [frontend/README.md](./frontend/README.md).

### Start locally (Windows PowerShell)

To view the homepage only, start the frontend and open `http://localhost:5173`:

```powershell
cd "D:\Fix AI\frontend"
npm install
npm run dev
```

For the complete working app, use the backend and frontend terminals below.

#### First-time setup

```powershell
cd "D:\Fix AI\backend"
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(48))"
notepad .env
```

Copy the locally generated value into `SECRET_KEY`. Set `ADMIN_EMAIL` and a private `ADMIN_PASSWORD` of at least 12 characters in `backend/.env`; the administrator is created on API startup. Never commit `.env` files.

```powershell
cd "D:\Fix AI\frontend"
npm install
Copy-Item .env.example .env
```

Configure `VITE_API_BASE_URL=http://127.0.0.1:8000` in `frontend/.env`.
To enable password recovery, configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, and `FRONTEND_URL` in `backend/.env`; see [backend/README.md](./backend/README.md). Without SMTP settings, sign-in and registration still work, but reset email requests show a setup error.

#### Run the application

Terminal 1 — backend API:

```powershell
cd "D:\Fix AI\backend"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

Terminal 2 — frontend website:

```powershell
cd "D:\Fix AI\frontend"
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`). Sign in using the admin credentials you configured, or register a customer account. Technician accounts require admin approval.

### Test accounts

No sample account passwords or customer records are committed. Register a customer at `/register` and a technician at `/register-technician`; the technician requires admin approval. Create the local administrator through `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the ignored backend `.env`, then sign in at `/login`. For isolated test accounts, use:

```powershell
cd "D:\Fix AI\backend"
.\.venv\Scripts\python.exe -m pytest tests -q
```

The test suite creates accounts and records in an in-memory SQLite database and does not use or alter the local application database.

### Screenshot checklist

Capture these locally after signing in with your own test accounts; no real user data should appear in screenshots:

- `screenshots/home-desktop.png` and `screenshots/home-mobile.png` — homepage at desktop and mobile widths.
- `screenshots/customer-repair-wizard.png` — customer request form/progress steps.
- `screenshots/customer-ai-analysis.png` — observed information, model output, safe checks, disclaimer.
- `screenshots/technician-parts-search.png` — search results and compatibility labels (use catalogue test data).
- `screenshots/admin-management.png` — pending technician, all requests/users, parts form.

Screenshots are a capture checklist, not pre-filled or fabricated images.

### Validate

```powershell
cd "D:\Fix AI\backend"
.\.venv\Scripts\python.exe -m pytest tests -q
.\.venv\Scripts\python.exe -m ml_training.train_symptoms
.\.venv\Scripts\python.exe -m ml_training.train_image
cd "D:\Fix AI\frontend"
npm run build
npm run lint
```

For browser-level end-to-end tests, follow the isolated-server setup in [frontend/README.md](./frontend/README.md), then run `npm run test:e2e` from `frontend/`.

The backend tests use isolated in-memory SQLite storage, including a complete account-to-repair-record flow. With no image photos in the class folders, image training reports missing data and skips model creation. For detailed setup, test, and training steps, see [backend/README.md](./backend/README.md) and [backend/ml_training/README.md](./backend/ml_training/README.md).
