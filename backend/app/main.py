import os
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, select, text

from . import models
from .database import BACKEND_DIR, Base, SessionLocal, engine
from .routers import ai, auth, conversations, notifications, parts, posts, repairs, technicians

load_dotenv(BACKEND_DIR / ".env")
UPLOAD_DIR = BACKEND_DIR / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


def ensure_legacy_columns():
    if engine.dialect.name == "sqlite":
        _make_conversation_requests_optional()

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
            "saved_technicians": "JSON NOT NULL DEFAULT '[]'",
        },
        "repair_requests": {
            "district": "VARCHAR(160)",
            "town": "VARCHAR(160)",
            "latitude": "FLOAT",
            "longitude": "FLOAT",
        },
        "messages": {
            "edited_at": "DATETIME",
            "deleted_for_everyone_at": "DATETIME",
            "delivered_at": "DATETIME",
            "reply_to_message_id": "INTEGER",
            "forwarded_from_message_id": "INTEGER",
        },
        "conversation_preferences": {
            "read_receipts": "BOOLEAN NOT NULL DEFAULT 1",
        },
        "feedback": {
            "technician_id": "INTEGER REFERENCES users(id)",
            "title": "VARCHAR(160)",
            "experience_category": "VARCHAR(80)",
            "updated_at": "DATETIME",
        },
    }
    with engine.begin() as connection:
        existing_tables = set(inspect(connection).get_table_names())
        for table, columns in additions.items():
            if table not in existing_tables:
                continue
            existing_columns = {column["name"] for column in inspect(connection).get_columns(table)}
            for name, sql_type in columns.items():
                if name not in existing_columns:
                    connection.execute(text(f'ALTER TABLE "{table}" ADD COLUMN "{name}" {sql_type}'))
        if "feedback" in existing_tables:
            connection.execute(text(
                """
                UPDATE feedback
                SET technician_id = (
                    SELECT assigned_technician_id
                    FROM repair_requests
                    WHERE repair_requests.id = feedback.repair_id
                )
                WHERE technician_id IS NULL
                """
            ))
            connection.execute(text(
                "CREATE INDEX IF NOT EXISTS ix_feedback_technician_id ON feedback (technician_id)"
            ))


def _make_conversation_requests_optional():
    with engine.connect() as connection:
        if "conversations" not in inspect(connection).get_table_names():
            return
        columns = inspect(connection).get_columns("conversations")
        request_id = next((column for column in columns if column["name"] == "request_id"), None)
        if request_id is None or request_id["nullable"]:
            return

        connection.exec_driver_sql("PRAGMA foreign_keys=OFF")
        connection.commit()
        try:
            with connection.begin():
                connection.exec_driver_sql(
                    """
                    CREATE TABLE conversations_new (
                        id INTEGER NOT NULL PRIMARY KEY,
                        request_id INTEGER,
                        customer_id INTEGER NOT NULL,
                        technician_id INTEGER NOT NULL,
                        created_at DATETIME NOT NULL,
                        FOREIGN KEY(request_id) REFERENCES repair_requests (id),
                        FOREIGN KEY(customer_id) REFERENCES users (id),
                        FOREIGN KEY(technician_id) REFERENCES users (id)
                    )
                    """
                )
                connection.exec_driver_sql(
                    """
                    INSERT INTO conversations_new (id, request_id, customer_id, technician_id, created_at)
                    SELECT id, request_id, customer_id, technician_id, created_at
                    FROM conversations
                    """
                )
                connection.exec_driver_sql("DROP TABLE conversations")
                connection.exec_driver_sql("ALTER TABLE conversations_new RENAME TO conversations")
                connection.exec_driver_sql(
                    "CREATE INDEX ix_conversations_request_id ON conversations (request_id)"
                )
                connection.exec_driver_sql(
                    "CREATE INDEX ix_conversations_customer_id ON conversations (customer_id)"
                )
                connection.exec_driver_sql(
                    "CREATE INDEX ix_conversations_technician_id ON conversations (technician_id)"
                )
        finally:
            connection.exec_driver_sql("PRAGMA foreign_keys=ON")
            connection.commit()


def ensure_conversation_uniqueness():
    if engine.dialect.name != "sqlite":
        return
    with engine.begin() as connection:
        if "conversations" not in inspect(connection).get_table_names():
            return
        connection.exec_driver_sql(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS uq_direct_conversation_pair
            ON conversations(customer_id, technician_id)
            WHERE request_id IS NULL
            """
        )


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    ensure_legacy_columns()
    ensure_conversation_uniqueness()
    yield


app = FastAPI(title="FixFlow AI API", version="0.5.0", lifespan=lifespan)
origins = [
    origin.strip()
    for origin in os.getenv(
        "FRONTEND_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174",
    ).split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(technicians.router)
app.include_router(technicians.locations_router)
app.include_router(repairs.router)
app.include_router(repairs.requests_router)
app.include_router(ai.router)
app.include_router(parts.router)
app.include_router(posts.router)
app.include_router(conversations.router)
app.include_router(notifications.router)
@app.get("/health")
def health():
    return {"status": "ok"}
