# FixFlow AI — Backend

## Stage 3: Repair workflow

FastAPI, SQLAlchemy, SQLite, JWT authentication, bcrypt password hashing, and multipart photo uploads. The SQLite schema includes users, repair requests, status history, and repair records. Appliance type is stored in the `appliance_category` field. Uploaded JPEG, PNG, and WebP files (maximum three, 8 MB each) are stored under `backend/uploads/`; photo-serving routes require an authenticated request participant.

### Local setup and API reference

#### Local setup (Windows PowerShell)

Python 3.11 is required. From the project root:

```powershell
cd "D:\Fix AI\backend"
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Before starting, replace `SECRET_KEY` in `.env` with a randomly generated secret of at least 32 characters. To create the initial admin account, configure both `ADMIN_EMAIL` and `ADMIN_PASSWORD`; the password must contain at least 12 characters. Do not commit `.env`.

Run the API from the `backend` directory:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

The API listens on `http://127.0.0.1:8000`; interactive API documentation is at `/docs`. The database is `backend/fixflow.db`. Allowed browser origins are configured through the comma-separated `FRONTEND_ORIGINS` setting.

#### Repair workflow API

- `POST /auth/register`, `POST /auth/login`, `GET /auth/me`
- `POST /auth/forgot-password`, `POST /auth/reset-password` — single-use, 30-minute password reset links
- `GET /technicians?area=...` — customers see only approved technicians in that area
- `POST /repairs` — multipart washing machine request and up to three photos
- `GET /repairs/my-requests` and `GET /repairs/{id}` — the requesting customer can only access their own request
- `GET /repairs/technician?status=new|accepted|active|completed`
- `GET /repairs/{id}` — technicians can view assigned requests or unassigned requests in their area
- `GET /repairs/{id}/photos/{filename}` — authorized customer or eligible technician only
- `POST /repairs/{id}/accept`, `POST /repairs/{id}/decline`
- `PATCH /repairs/{id}/status` — assigned technician only; status changes and notes are recorded in `status_history`
- Completion requires diagnosis, work performed, parts used, labor/parts cost, customer notes, and warranty days, stored in `repair_records`
- `GET /admin/technicians/pending`, `GET /admin/users`, and `POST /admin/technicians/{id}/approve|reject` — admin only
- `POST /ai/analyze/{request_id}` — analyze an authorized request and persist an `ai_analyses` record
- `GET /ai/analysis/{request_id}` — read the latest saved analysis, owner/eligible technician only
- `GET /ai/similar-cases/{request_id}` — technician-only, up to three anonymized real completed repair cases

Frontend route protection is convenience only. The API independently enforces user roles, request ownership, technician approval, area matching, and assignment before updates.

## Core flow: location-based matching and messaging

Technician registration/profile supports district, town, coordinates, service radius, bio, available days, languages, and years of experience. Customer profile location can be updated with `PATCH /auth/profile`. New and existing SQLite databases are initialized with the added profile and request-location columns at API startup.

- `GET /technicians/districts` returns the editable static location catalogue in `app/data/districts.json`. It currently contains Tamil Nadu districts and selected towns. Coordinates are approximate and must be double-checked before production use.
- `GET /technicians/search?lat=13.08&lng=80.27&district=Chennai&town=Chennai&max_km=50&sort=distance` lists only active, admin-approved technicians with coordinates. Distance uses haversine; the result contains service-radius membership and real completed-request counts only. No ratings/reviews are fabricated.
- `POST /requests` is an alias for the existing washing-machine request endpoint and accepts `technician_id`, district/town and coordinates. Selecting a technician creates a private conversation and an automatic request-summary message.
- `GET /conversations`, `GET /conversations/{id}/messages`, and `POST /conversations/{id}/messages` support participant-only inbox and chat access. Reading messages marks incoming messages read. Appointment proposals are persisted as `appointment` messages at `POST /conversations/{id}/appointment`.
- Technician phone and street address are hidden until that technician accepts the request. Existing request accept/decline and status endpoints remain available. Appointment status updates also create a special appointment message.
- `POST /ai/symptom` accepts `{"request_id": 123}` and is restricted to an approved technician who can view the request. Similar completed cases are technician-only. Customer repair detail and existing AI endpoints remain owner-protected.

Run the backend pytest suite to validate distance ordering/radius checks, private chat access, and pre-accept contact privacy.

Password reset email requires SMTP settings in `backend/.env`: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, and `FRONTEND_URL`. For Gmail, use `smtp.gmail.com`, port `587`, and an app password (not your account password). The reset page uses `FRONTEND_URL`; set it to the address where your frontend is running. Email credentials must remain private and must not be committed. If SMTP is missing or fails, the API reports an error instead of pretending the email was sent.

SQLite relative paths are resolved relative to the backend folder, regardless of which terminal folder starts Uvicorn. For a fresh presentation database without deleting existing local records, set `DATABASE_URL=sqlite:///./fixflow-presentation.db` in the ignored local `.env`; the prior `fixflow.db` remains untouched.

#### Stage 3 test checklist

Run automated workflow and authorization tests:

```powershell
.\.venv\Scripts\python.exe -m pytest tests -q
```

Interactive test with two accounts:

1. Register a customer, then register a technician serving the same area.
2. Approve the technician using an admin account, or set `technician_status=approved` for the test technician in the local database.
3. Sign in as the customer and submit a washing-machine request with details, a symptom, up to three photos, address, area, and a preferred time; optionally select the technician.
4. Sign in as the technician and verify the request is visible only in the matching area (or assigned list); open it and inspect the address, description, and photos.
5. Accept the request, propose an appointment, start the repair, and verify each event and note is added to `status_history`.
6. Attempt completion without a repair record and verify the API rejects it. Submit all required repair-record fields and complete the repair.
7. Sign back in as the customer and verify the status tracker, notes, appointment, photos, and repair record.
8. Use a second customer token to request the detail/photo endpoints and verify they return not found. Use a different technician token to attempt updates and verify access is denied.

The test suite runs against an isolated in-memory SQLite database and includes customer ownership, assigned-technician authorization, matching-area visibility, request state transitions, completion requirements, and photo privacy.

## Stage 5: Catalogue and administration

- `GET /parts/search?query=...&repair_id=...` searches name, part number, appliance brand, and model. The technician must be approved and allowed to view the associated request.
- `POST /admin/parts`, `GET /admin/parts`, `PUT /admin/parts/{id}` — admin-only catalogue management; part numbers are unique.
- Compatibility is calculated by the API: exact listed model for the same appliance category gives “Confirmed by catalogue data”; matching brand only gives “Potential match, requires verification”; otherwise “Insufficient information.”
- During an assigned repair, a technician can search the catalogue and include part IDs/quantities in the required completion record. The API revalidates the part and computes the compatibility label; the customer can see recorded catalogue parts in their repair record.
- `GET /admin/repair-requests` lists requests for admins.
- `PATCH /admin/users/{id}/active?active=false|true` deactivates/reactivates accounts. Admins cannot deactivate their own account; inactive tokens are rejected by authentication.

### Stage 5 test checklist

Run the backend suite from `backend/`:

```powershell
.\.venv\Scripts\python.exe -m pytest tests -q
```

The suite includes dedicated authentication/role/request-creation tests and a complete customer -> admin approval/catalogue -> technician accept/start/complete-with-part -> customer read-back flow. It also checks all three compatibility labels, admin-only management, account deactivation, own-account protection, and request access restrictions.

Interactive checks:

1. Register a customer and a technician, configure an admin through `.env`, sign in as admin, approve the technician, and add a catalogue part with a sample appliance brand/model.
2. Sign in as a customer and create a repair request that includes that exact model; register another request with only a matching brand and one with no matching catalogue details.
3. Sign in as the assigned technician, search by part name, number, brand, or model, verify each compatibility message, add a part, finish the repair record, and complete the repair.
4. Sign in as the customer and verify the completed record shows the selected catalogue part and quantity.
5. In admin, open all requests and users, deactivate a non-admin test account, and verify that account cannot authenticate. Reactivate it and verify sign-in works again.
6. Confirm a customer and pending technician receive 403 from admin endpoints and that a technician cannot search parts for a request outside their allowed area/assignment.

## Test account and screenshot guidance

Do not use hard-coded sample credentials. Register customer and technician accounts in the UI for manual checks; technician approval is performed by the admin account seeded with local environment values. Pytest uses isolated in-memory accounts and does not touch the persistent local database.

Suggested screenshots are listed in the root [README](../README.md); capture local screens with test data only. Do not commit credentials, private customer addresses, or real repair photos in screenshots.

## Stage 4: ML assistance

Training code is kept separately under `ml_training/`; inference modules are under `app/ml/`. Install the expanded dependencies in `requirements.txt`, then train the symptom model:

```powershell
cd "D:\Fix AI\backend"
.\.venv\Scripts\python.exe -m ml_training.generate_symptoms
.\.venv\Scripts\python.exe -m ml_training.train_symptoms
```

The symptom training set contains 400 generated labeled examples with an 80/20 group-held-out split. Its accuracy on the 80 synthetic test sentences is 97.5%; this is a project demonstration metric, not verified real-world model quality. The joblib model is saved under `app/ml/models/`; validation metrics, a classification report, and a confusion-matrix PNG are saved under `ml_training/results/`.

The appliance classifier uses transfer learning from torchvision MobileNetV2. Add at least 10 valid images in each of `ml_training/data/images/{washing_machine,refrigerator,air_conditioner,dishwasher,other}/` before running:

```powershell
.\.venv\Scripts\python.exe -m ml_training.train_image
```

One hundred varied, rights-cleared photos per class is a better minimum for useful evaluation. Review Kaggle dataset licenses or use photos you own/have permission to use. The script skips cleanly when folders are empty and does not create predictions or a model artifact. See [ml_training/README.md](./ml_training/README.md) for complete data instructions. Optional OCR was not added because neither pytesseract nor the Tesseract executable is available.

`POST /ai/analyze/{request_id}` stores each authorized analysis in `ai_analyses`; `GET /ai/analysis/{request_id}` returns the latest saved result. Customers must own the request. Symptom predictions and `/ai/similar-cases/{request_id}` are technician-only; approved technicians must be assigned to the request or have it available in their service area. Similar cases contain no customer names, addresses, or request IDs and use existing completed repair records only.

The symptom and image model inference functions return `{"available": false}` when their model artifact is missing. The API persists availability along with the observed request fields and any available real case matches. Image classification is appliance-category recognition only, not fault diagnosis.

### Stage 4 test checklist

1. Train the symptom classifier and confirm 400 source rows, 320 training rows, 80 test rows, accuracy, the per-class report, and `symptom_confusion_matrix.png`.
2. With no image photos in the class folders, run `train_image`; confirm it reports the five class counts and skips without saving a model.
3. Submit a customer repair request and confirm the AI analysis page shows observed details and image output; symptom suggestions and similar cases are restricted to eligible technicians.
4. Verify the disclaimer is shown and every suggested check stays external; no guidance should instruct opening panels or handling wiring.
5. Add completed records and check the top-three case results for similarity and matched terms; with zero matches, confirm no cases are invented.
6. Confirm a different customer receives 404 for analysis, and any customer receives 403 for similar-case endpoints; an eligible technician can view similar cases and request symptom suggestions.
7. Remove/rename a model artifact and confirm the corresponding model result is unavailable rather than fabricated.
