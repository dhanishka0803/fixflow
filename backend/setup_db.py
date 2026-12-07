"""One-time setup: create all tables and seed the admin account."""
from app.database import engine, Base, SessionLocal
from app import models
from app.security import hash_password
from sqlalchemy import inspect, select, text

# Create all tables
Base.metadata.create_all(bind=engine)
print("Tables created.")

# Add any missing columns (legacy migration)
additions = {
    "users": {
        "district": "VARCHAR(160)",
        "town": "VARCHAR(160)",
        "latitude": "FLOAT",
        "longitude": "FLOAT",
        "service_radius_km": "FLOAT",
        "bio": "TEXT",
        "available_days": "JSON NOT NULL DEFAULT '[]'",
        "languages": "JSON NOT NULL DEFAULT '[]'",
        "experience_years": "INTEGER",
        "appliances": "JSON NOT NULL DEFAULT '[]'",
    },
    "repair_requests": {
        "district": "VARCHAR(160)",
        "town": "VARCHAR(160)",
        "latitude": "FLOAT",
        "longitude": "FLOAT",
    },
}
with engine.begin() as conn:
    for table, columns in additions.items():
        existing = {c["name"] for c in inspect(conn).get_columns(table)}
        for col, col_type in columns.items():
            if col not in existing:
                conn.execute(text(f'ALTER TABLE "{table}" ADD COLUMN "{col}" {col_type}'))
                print(f"  Added column {table}.{col}")

# Seed admin
db = SessionLocal()
existing = db.scalar(select(models.User).where(models.User.email == "admin@fixflow.com"))
if not existing:
    db.add(models.User(
        name="FixFlow Administrator",
        email="admin@fixflow.com",
        password_hash=hash_password("FixFlow@Admin123"),
        role="admin",
        is_active=True,
        available_days=[],
        languages=[],
        appliances=[],
    ))
    db.commit()
    print("Admin created: admin@fixflow.com / FixFlow@Admin123")
else:
    print(f"Admin already exists: {existing.email}")

# Show all users
users = list(db.scalars(select(models.User)))
print(f"\nTotal users in DB: {len(users)}")
for u in users:
    print(f"  {u.email}  role={u.role}  active={u.is_active}")
db.close()
