# FixFlow AI — Frontend

## Stage 1: Homepage

Implemented the responsive FixFlow AI homepage using the supplied design reference: sticky navigation with a mobile menu, hero, trust strip, repair steps, appliance categories, AI feature section, technician section, final CTA, and footer. Missing photos use labeled local placeholders in `public/images/`. The page uses the specified brand colors, Manrope and Instrument Serif, keyboard focus styles, and reduced-motion handling.

### Start

```powershell
cd .\frontend
npm install
npm run dev
```

### Checks

```powershell
npm run build
npm run lint
```

- Check the homepage at desktop, tablet, and mobile widths.
- Open and close the mobile navigation; follow its section links.
- Confirm each photo displays its labeled placeholder until a local image is added.
- Confirm the AI verification note is visible.
- Verify keyboard focus and reduced-motion behavior.

Stage 1 is a front-end-only homepage; backend startup and authentication are out of scope.

## Stage 2: Frontend authentication and workspaces

Added customer registration, technician application registration, sign-in, persistent JWT authorization headers, role-gated customer/technician/admin routes, repair request submission and history, technician status tabs, and admin technician review/user listing. Loading, validation, server-error, and toast states are included. The frontend calls a separately running backend; this stage does not create backend code.

The login page includes password recovery. Configure SMTP in `backend/.env` for actual email delivery; the forgot-password screen reports a clear configuration error when SMTP is unavailable. Reset links expire after 30 minutes and can only be used once.

Configure the backend origin in `frontend/.env` using `.env.example` as a template:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000
```

`frontend/.env` is ignored by git. Copy `.env.example` to `.env` and change the URL for your local backend.

### Expected API contract

The backend is not present in this workspace, so these conventional endpoints and JSON shapes are the integration contract currently used by the frontend:

- `POST /auth/register` — `{ name, email, password, role, phone? }`
- `POST /auth/login` — `{ access_token, token_type, user: { id, name, email, role, technician_status? } }`
- `GET /auth/me` — authenticated user object
- `GET /repairs/my-requests` — customer repair-request array
- `POST /repairs` — `{ appliance_category: "washing_machine", description }`
- `GET /repairs/technician?status=new|accepted|active|completed` — technician repair-request array
- `GET /admin/technicians/pending` and `GET /admin/users` — admin-only arrays
- `POST /admin/technicians/{id}/approve` and `/admin/technicians/{id}/reject` — admin-only actions

The backend must independently authorize every protected endpoint; frontend route guards are not a substitute for server-side role checks. Login users (including admins) must be provisioned by the backend/admin; public registration only creates customer and technician accounts.

### Stage 2 checks

- Start the backend and frontend; verify `VITE_API_BASE_URL` matches the backend origin and CORS permits the frontend origin.
- Register a customer, sign in, submit a washing-machine repair request, and verify it appears in the customer request list.
- Register a technician, verify the pending state, then sign in as an approved technician and test all four request tabs.
- Sign in as an admin; approve and reject pending technician applications and verify the user list.
- While signed in as a customer, open `/admin` and `/technician`; verify redirects to the customer workspace. Repeat for other role mismatches.
- Verify invalid form values, API errors, offline server, loading states, session reload, and sign-out.

At the end of Stage 2, the backend was not yet present; Stage 3 adds the API and documents its current integration contract below.

## Stage 3: Repair workflow

Added the five-step washing-machine request wizard with appliance details, symptom, up to three image uploads, address/area, preferred time, optional approved technician selection, and a final review. Customers can open their own request detail and follow its status history. Technicians can browse assigned or unassigned requests for their service area, accept, decline an accepted request, propose appointment times, move assigned work through its lifecycle, and submit all required repair-record fields before completion. Repair photos are fetched through authenticated endpoints.

Frontend API calls use `VITE_API_BASE_URL` from `.env`. See [../backend/README.md](../backend/README.md) for backend setup, endpoints, and the full two-account workflow test checklist.

## Stage 4: Machine-learning assistance

Added a customer AI analysis page showing observed request information, available symptom/image model suggestions and confidence, similar completed cases, safe external checks, and the required verification disclaimer. Technicians see anonymized similar completed-case records on request detail. Missing models are surfaced as unavailable; no predictions or cases are fabricated. Image model training instructions and metrics are in [../backend/ml_training/README.md](../backend/ml_training/README.md).

## Stage 5: Parts catalogue and admin workspace

Technicians can search catalogue parts by name, part number, brand, or model, review server-computed compatibility labels, and include selected parts and quantities in completion records. Admins can add/edit catalogue parts, inspect all repair requests, deactivate/reactivate accounts, and continue technician approvals. Loading skeletons, empty states, retryable errors, a route error boundary, a not-found page, and responsive catalogue/admin controls are included.

Check `npm run build` and `npm run lint` from `frontend/`. The backend pytest suite exercises the integrated account, role access, request, catalogue, and repair-record workflows.

### Browser end-to-end checks

The Playwright suite in `e2e/` covers mobile layouts on the homepage, login, both registration pages, customer workspace/request wizard/request detail/AI analysis, technician workspace/request detail, admin management, and not-found page. It also checks browser console errors and customer role-based redirects, and exercises customer request submission with AI suggestions, technician repair completion with a catalogue part, and admin technician/request/user/catalogue management.

Start the backend against a disposable SQLite database with an administrator provisioned through `ADMIN_EMAIL` and `ADMIN_PASSWORD`; set `FRONTEND_ORIGINS` to include the Vite origin. Start Vite with `VITE_API_BASE_URL` pointing to that API, then run:

```powershell
$env:E2E_API_URL = "http://127.0.0.1:8001"
$env:E2E_BASE_URL = "http://127.0.0.1:5175"
$env:E2E_ADMIN_EMAIL = $env:ADMIN_EMAIL
$env:E2E_ADMIN_PASSWORD = $env:ADMIN_PASSWORD
npm run test:e2e
```

The tests create disposable accounts and repairs; do not point them at production or a database containing real customer information. Install the browser once with `npx playwright install chromium`.

## Frontend stack

Vite, React, TypeScript, Tailwind CSS, Framer Motion, react-router-dom, and Axios.
