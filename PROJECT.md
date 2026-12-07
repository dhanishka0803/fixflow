# FixFlow AI — Project Brief

## Project

FixFlow AI is an appliance repair coordination platform and college ML project.
Its users are Customers, Technicians, and Admins.
Phase 1 supports washing machines. Appliance category must be stored as a database field so more categories can be added later without rewriting code.

## Required stack — do not change

- `frontend/`: Vite, React, TypeScript, Tailwind CSS, Framer Motion, react-router-dom, and axios.
- `backend/`: Python 3.11, FastAPI, SQLAlchemy, SQLite file database, JWT authentication using `python-jose` and `passlib[bcrypt]`, and `python-multipart` for uploads.
- `backend/app/ml/`: scikit-learn, joblib, Pillow, plus torch and torchvision for the image model.
- Store uploaded images in `backend/uploads/`.
- Store secrets in `.env` files; never put secrets in code.

## Design

Follow `design/fixflow-home.html` exactly, including its forest green (`#123C32`), cream (`#F7F5EE`), lime (`#C8E56A`), Manrope, and Instrument Serif design language.
Do not use purple gradients or a generic dashboard look.

## Project rules

1. Work only on the stage the user names. Do not build later stages.
2. Every button must perform a real action. Do not use fake links or present fake data as real. Label demo records “Demo”.
3. Never show a success message when a request fails. Show clear errors.
4. Never fake ML output. If a model file is missing, return `{"available": false}` and display “AI analysis unavailable”.
5. AI results are suggestions only. Always show: “AI suggestions are preliminary. A qualified technician must verify the actual fault.”
6. Never tell customers to open electrical equipment or handle wiring.
7. Enforce role-based access on both frontend and backend: customers cannot access technician or admin routes.
8. After each stage, run the code, fix all errors, and provide exact frontend and backend start commands plus a test checklist.
9. Add a section to `README.md` for each completed stage.
