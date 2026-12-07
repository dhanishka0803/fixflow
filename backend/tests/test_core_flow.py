from .conftest import register_user
from datetime import datetime, timedelta, timezone


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def register_technician(client, email, *, latitude, longitude, radius):
    response = client.post(
        "/auth/register",
        json={
            "name": email.split("@")[0],
            "email": email,
            "password": "StrongPassword123",
            "role": "technician",
            "area": "North",
            "district": "Chennai",
            "town": "Chennai",
            "latitude": latitude,
            "longitude": longitude,
            "service_radius_km": radius,
            "experience_years": 5,
            "bio": "Washing machine technician",
            "available_days": ["Monday", "Tuesday"],
            "languages": ["Tamil", "English"],
        },
    )
    assert response.status_code == 201, response.text
    technician = response.json()
    login = client.post(
        "/auth/login",
        json={"email": email, "password": "StrongPassword123"},
    )
    assert login.status_code == 200
    return technician, login.json()["access_token"]


def test_technician_search_distance_sort_and_service_radius(client, test_session_factory):
    from app.models import User

    customer_token, _customer = register_user(client, "customer", "distance-customer@example.com")
    near, _ = register_technician(
        client, "near-tech@example.com", latitude=13.01, longitude=80.27, radius=3
    )
    far, _ = register_technician(
        client, "far-tech@example.com", latitude=13.20, longitude=80.27, radius=5
    )
    pending, _ = register_technician(
        client,
        "pending-tech@example.com",
        latitude=13.02,
        longitude=80.27,
        radius=3,
    )
    with test_session_factory() as db:
        db.get(User, near["id"]).technician_status = "approved"
        db.get(User, far["id"]).technician_status = "approved"
        db.commit()

    response = client.get(
        "/technicians/search",
        params={"lat": 13.0, "lng": 80.27, "district": "Chennai", "max_km": 50, "sort": "distance"},
        headers=auth(customer_token),
    )
    assert response.status_code == 200, response.text
    results = response.json()
    # All three technicians are now discoverable (no approval gate)
    ids = [item["id"] for item in results]
    assert near["id"] in ids
    assert far["id"] in ids
    assert results[0]["distance_km"] <= results[-1]["distance_km"]
    assert results[0]["inside_service_radius"] is True


def test_direct_chat_is_allowed_without_approval(client):
    customer_token, _customer = register_user(client, "customer", "chat-direct-customer@example.com")
    technician, _ = register_technician(
        client, "chat-direct-tech@example.com", latitude=13.01, longitude=80.27, radius=5
    )

    response = client.post(
        "/conversations/direct",
        params={"technician_id": technician["id"]},
        headers=auth(customer_token),
    )

    assert response.status_code == 201, response.text
    assert response.json()["created"] is True
    reopened = client.post(
        "/conversations/direct",
        params={"technician_id": technician["id"]},
        headers=auth(customer_token),
    )
    assert reopened.status_code == 201, reopened.text
    assert reopened.json() == {"id": response.json()["id"], "created": False}

    conversation_id = response.json()["id"]
    sent = client.post(
        f"/conversations/{conversation_id}/messages",
        json={"body": "Hello, I need help."},
        headers=auth(customer_token),
    )
    assert sent.status_code == 201, sent.text
    technician_login = client.post(
        "/auth/login",
        json={"email": "chat-direct-tech@example.com", "password": "StrongPassword123"},
    )
    technician_token = technician_login.json()["access_token"]
    received = client.get(
        f"/conversations/{conversation_id}/messages",
        headers=auth(technician_token),
    )
    assert received.status_code == 200
    assert received.json()[0]["body"] == "Hello, I need help."
    reply = client.post(
        f"/conversations/{conversation_id}/messages",
        json={"body": "How can I help?"},
        headers=auth(technician_token),
    )
    assert reply.status_code == 201
    history = client.get(
        f"/conversations/{conversation_id}/messages",
        headers=auth(customer_token),
    )
    assert [message["body"] for message in history.json()] == [
        "Hello, I need help.",
        "How can I help?",
    ]


def test_message_actions_are_persisted_and_participant_scoped(client, test_session_factory):
    from app.models import Message

    customer_token, customer = register_user(
        client, "customer", "message-actions-customer@example.com"
    )
    technician, technician_token = register_technician(
        client,
        "message-actions-tech@example.com",
        latitude=13.01,
        longitude=80.27,
        radius=5,
    )
    outsider_token, _ = register_user(client, "customer", "message-actions-outsider@example.com")
    conversation = client.post(
        "/conversations/direct",
        params={"technician_id": technician["id"]},
        headers=auth(customer_token),
    ).json()
    conversation_id = conversation["id"]

    sent = client.post(
        f"/conversations/{conversation_id}/messages",
        json={"body": "Original message"},
        headers=auth(customer_token),
    )
    assert sent.status_code == 201
    message_id = sent.json()["id"]
    edited = client.patch(
        f"/conversations/{conversation_id}/messages/{message_id}",
        json={"body": "Updated message"},
        headers=auth(customer_token),
    )
    assert edited.status_code == 200
    assert edited.json()["id"] == message_id
    assert edited.json()["body"] == "Updated message"
    assert edited.json()["edited_at"]
    assert client.patch(
        f"/conversations/{conversation_id}/messages/{message_id}",
        json={"body": "Not yours"},
        headers=auth(technician_token),
    ).status_code == 403
    assert client.get(
        f"/conversations/{conversation_id}/search",
        params={"q": "Updated"},
        headers=auth(technician_token),
    ).json()[0]["id"] == message_id
    assert client.get(
        f"/conversations/{conversation_id}/messages",
        headers=auth(outsider_token),
    ).status_code == 404
    expired = client.post(
        f"/conversations/{conversation_id}/messages",
        json={"body": "Outside the edit window"},
        headers=auth(customer_token),
    ).json()
    with test_session_factory() as db:
        db.get(Message, expired["id"]).created_at = datetime.now(timezone.utc) - timedelta(minutes=16)
        db.commit()
    assert client.patch(
        f"/conversations/{conversation_id}/messages/{expired['id']}",
        json={"body": "Too late"},
        headers=auth(customer_token),
    ).status_code == 409
    assert client.post(
        f"/conversations/{conversation_id}/messages/{expired['id']}/delete-for-everyone",
        headers=auth(customer_token),
    ).status_code == 409

    reply = client.post(
        f"/conversations/{conversation_id}/messages",
        json={"body": "Reply", "reply_to_message_id": message_id},
        headers=auth(technician_token),
    )
    assert reply.status_code == 201
    assert reply.json()["reply_to_message_id"] == message_id
    assert reply.json()["reply_preview"] == "Updated message"
    reaction = client.put(
        f"/conversations/{conversation_id}/messages/{message_id}/reaction",
        json={"emoji": "❤️"},
        headers=auth(technician_token),
    )
    assert reaction.status_code == 200
    assert reaction.json()["reactions"] == [{"user_id": technician["id"], "emoji": "❤️"}]
    removed_reaction = client.put(
        f"/conversations/{conversation_id}/messages/{message_id}/reaction",
        json={"emoji": "❤️"},
        headers=auth(technician_token),
    )
    assert removed_reaction.json()["reactions"] == []

    assert client.post(
        f"/conversations/{conversation_id}/messages/{message_id}/delete-for-me",
        headers=auth(customer_token),
    ).status_code == 200
    customer_messages = client.get(
        f"/conversations/{conversation_id}/messages", headers=auth(customer_token)
    ).json()
    technician_messages = client.get(
        f"/conversations/{conversation_id}/messages", headers=auth(technician_token)
    ).json()
    assert message_id not in {message["id"] for message in customer_messages}
    assert message_id in {message["id"] for message in technician_messages}

    technician_message_id = reply.json()["id"]
    assert client.post(
        f"/conversations/{conversation_id}/messages/{technician_message_id}/delete-for-everyone",
        headers=auth(customer_token),
    ).status_code == 403
    deleted = client.post(
        f"/conversations/{conversation_id}/messages/{technician_message_id}/delete-for-everyone",
        headers=auth(technician_token),
    )
    assert deleted.status_code == 200
    assert deleted.json()["body"] == "This message was deleted."
    assert client.get(
        f"/conversations/{conversation_id}/messages", headers=auth(customer_token)
    ).json()[-1]["deleted_for_everyone_at"]

    preferences = client.patch(
        f"/conversations/{conversation_id}/preferences",
        json={"muted": True, "pinned": True, "archived": True, "read_receipts": False},
        headers=auth(customer_token),
    )
    assert preferences.json() == {
        "muted": True,
        "pinned": True,
        "archived": True,
        "read_receipts": False,
    }
    new_incoming = client.post(
        f"/conversations/{conversation_id}/messages",
        json={"body": "Read receipt privacy"},
        headers=auth(technician_token),
    ).json()
    customer_history = client.get(
        f"/conversations/{conversation_id}/messages",
        headers=auth(customer_token),
    ).json()
    private_receipt = next(item for item in customer_history if item["id"] == new_incoming["id"])
    assert private_receipt["delivered_at"]
    assert private_receipt["read_at"]
    technician_history = client.get(
        f"/conversations/{conversation_id}/messages",
        headers=auth(technician_token),
    ).json()
    hidden_receipt = next(item for item in technician_history if item["id"] == new_incoming["id"])
    assert hidden_receipt["read_at"] is None
    assert client.post(
        f"/conversations/{conversation_id}/typing",
        json={"typing": True},
        headers=auth(customer_token),
    ).status_code == 200
    assert client.get(
        f"/conversations/{conversation_id}/typing", headers=auth(technician_token)
    ).json()["typing"] is True
    assert client.post(
        f"/conversations/{conversation_id}/mark-unread",
        headers=auth(customer_token),
    ).json()["marked_unread"] is True
    marked = next(
        item
        for item in client.get("/conversations", headers=auth(customer_token)).json()
        if item["id"] == conversation_id
    )
    assert marked["marked_unread"] is True
    client.get(f"/conversations/{conversation_id}/messages", headers=auth(customer_token))
    assert client.post(
        f"/conversations/{conversation_id}/clear-for-me",
        headers=auth(customer_token),
    ).json()["cleared"] is True
    assert client.get(
        f"/conversations/{conversation_id}/messages", headers=auth(customer_token)
    ).json() == []
    assert client.get(
        f"/conversations/{conversation_id}/messages", headers=auth(technician_token)
    ).json()


def test_image_and_voice_media_are_persisted_and_visible_to_both_participants(client):
    from io import BytesIO
    from PIL import Image

    customer_token, _customer = register_user(
        client, "customer", "media-customer@example.com"
    )
    technician, technician_token = register_technician(
        client,
        "media-tech@example.com",
        latitude=13.01,
        longitude=80.27,
        radius=5,
    )
    second_technician, second_technician_token = register_technician(
        client,
        "media-forward-tech@example.com",
        latitude=13.02,
        longitude=80.28,
        radius=5,
    )
    outsider_token, _outsider = register_user(
        client, "customer", "media-outsider@example.com"
    )

    created = client.post(
        "/conversations/direct",
        params={"technician_id": technician["id"]},
        headers=auth(customer_token),
    )
    assert created.status_code == 201
    conversation_id = created.json()["id"]
    destination = client.post(
        "/conversations/direct",
        params={"technician_id": second_technician["id"]},
        headers=auth(customer_token),
    ).json()

    image_buffer = BytesIO()
    Image.new("RGB", (2, 2), color=(18, 60, 50)).save(image_buffer, format="PNG")
    image_upload = client.post(
        f"/conversations/{conversation_id}/attachments",
        files={"file": ("washing-machine.png", image_buffer.getvalue(), "image/png")},
        data={"body": ""},
        headers=auth(customer_token),
    )
    assert image_upload.status_code == 201, image_upload.text
    image_message = image_upload.json()
    assert image_message["kind"] == "image"
    assert image_message["body"] == ""
    assert image_message["attachments"][0]["kind"] == "image"
    forwarded = client.post(
        f"/conversations/{conversation_id}/messages/{image_message['id']}/forward",
        json={"destination_conversation_id": destination["id"]},
        headers=auth(customer_token),
    )
    assert forwarded.status_code == 201, forwarded.text
    assert forwarded.json()["forwarded"] is True
    forwarded_messages = client.get(
        f"/conversations/{destination['id']}/messages",
        headers=auth(second_technician_token),
    ).json()
    forwarded_attachment = forwarded_messages[0]["attachments"][0]
    forwarded_download = client.get(
        f"/conversations/attachments/{forwarded_attachment['id']}",
        headers=auth(second_technician_token),
    )
    assert forwarded_download.content == image_buffer.getvalue()

    technician_messages = client.get(
        f"/conversations/{conversation_id}/messages",
        headers=auth(technician_token),
    )
    assert technician_messages.status_code == 200
    image_attachment = technician_messages.json()[0]["attachments"][0]
    download = client.get(
        f"/conversations/attachments/{image_attachment['id']}",
        headers=auth(technician_token),
    )
    assert download.status_code == 200
    assert download.headers["content-type"].startswith("image/")
    assert download.content == image_buffer.getvalue()
    media_reply = client.post(
        f"/conversations/{conversation_id}/messages",
        json={"body": "I can see the photo.", "reply_to_message_id": image_message["id"]},
        headers=auth(technician_token),
    )
    assert media_reply.status_code == 201
    assert media_reply.json()["reply_preview"] == "Image message"

    assert client.get(
        f"/conversations/attachments/{image_attachment['id']}",
        headers=auth(outsider_token),
    ).status_code == 404
    deleted_image = client.post(
        f"/conversations/{conversation_id}/messages/{image_message['id']}/delete-for-everyone",
        headers=auth(customer_token),
    )
    assert deleted_image.status_code == 200
    assert client.get(
        f"/conversations/attachments/{image_attachment['id']}",
        headers=auth(technician_token),
    ).status_code == 404
    assert client.get(
        f"/conversations/attachments/{forwarded_attachment['id']}",
        headers=auth(second_technician_token),
    ).status_code == 200

    wav_header = (
        b"RIFF"
        + (36).to_bytes(4, "little")
        + b"WAVEfmt "
        + (16).to_bytes(4, "little")
        + (1).to_bytes(2, "little")
        + (1).to_bytes(2, "little")
        + (8000).to_bytes(4, "little")
        + (16000).to_bytes(4, "little")
        + (2).to_bytes(2, "little")
        + (16).to_bytes(2, "little")
        + b"data"
        + (0).to_bytes(4, "little")
    )
    wav_header += b"\0" * 500
    voice_upload = client.post(
        f"/conversations/{conversation_id}/attachments",
        files={"file": ("voice.wav", wav_header, "audio/wav")},
        data={"duration_seconds": "3"},
        headers=auth(customer_token),
    )
    assert voice_upload.status_code == 201, voice_upload.text
    assert voice_upload.json()["kind"] == "voice"


def test_legacy_conversation_migration_makes_request_optional_and_preserves_messages(
    monkeypatch, tmp_path
):
    from sqlalchemy import create_engine, inspect, text
    import app.main as main

    legacy_engine = create_engine(f"sqlite:///{tmp_path / 'legacy.db'}")
    with legacy_engine.begin() as connection:
        connection.exec_driver_sql("CREATE TABLE users (id INTEGER PRIMARY KEY)")
        connection.exec_driver_sql("CREATE TABLE repair_requests (id INTEGER PRIMARY KEY)")
        connection.exec_driver_sql(
            """
            CREATE TABLE conversations (
                id INTEGER NOT NULL PRIMARY KEY,
                request_id INTEGER NOT NULL,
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
            CREATE TABLE messages (
                id INTEGER NOT NULL PRIMARY KEY,
                conversation_id INTEGER NOT NULL,
                sender_id INTEGER NOT NULL,
                body TEXT NOT NULL,
                kind VARCHAR(32) NOT NULL,
                created_at DATETIME NOT NULL,
                read_at DATETIME,
                FOREIGN KEY(conversation_id) REFERENCES conversations (id),
                FOREIGN KEY(sender_id) REFERENCES users (id)
            )
            """
        )
        connection.exec_driver_sql("INSERT INTO users (id) VALUES (1), (2)")
        connection.exec_driver_sql("INSERT INTO repair_requests (id) VALUES (10)")
        connection.exec_driver_sql(
            "INSERT INTO conversations VALUES (20, 10, 1, 2, '2026-01-01 00:00:00')"
        )
        connection.exec_driver_sql(
            "INSERT INTO messages VALUES (30, 20, 1, 'Existing message', 'text', '2026-01-01 00:00:00', NULL)"
        )

    monkeypatch.setattr(main, "engine", legacy_engine)
    main.ensure_legacy_columns()

    columns = inspect(legacy_engine).get_columns("conversations")
    request_id = next(column for column in columns if column["name"] == "request_id")
    assert request_id["nullable"] is True
    message_columns = {
        column["name"] for column in inspect(legacy_engine).get_columns("messages")
    }
    assert {
        "edited_at",
        "deleted_for_everyone_at",
        "delivered_at",
        "reply_to_message_id",
        "forwarded_from_message_id",
    }.issubset(message_columns)
    with legacy_engine.connect() as connection:
        assert connection.execute(
            text("SELECT id, request_id, customer_id, technician_id FROM conversations")
        ).one() == (20, 10, 1, 2)
        assert connection.execute(
            text("SELECT id, conversation_id, body FROM messages")
        ).one() == (30, 20, "Existing message")
    legacy_engine.dispose()


def test_conversation_is_private_and_contact_is_hidden_until_accept(client, test_session_factory):
    from app.models import User

    customer_registration = client.post(
        "/auth/register",
        json={
            "name": "Chat Customer",
            "email": "chat-customer@example.com",
            "password": "StrongPassword123",
            "role": "customer",
            "phone": "+91-9000000000",
            "district": "Chennai",
            "town": "Chennai",
            "latitude": 13.0,
            "longitude": 80.27,
        },
    )
    assert customer_registration.status_code == 201, customer_registration.text
    customer_login = client.post(
        "/auth/login",
        json={"email": "chat-customer@example.com", "password": "StrongPassword123"},
    )
    customer_token = customer_login.json()["access_token"]
    technician, technician_token = register_technician(
        client, "chat-tech@example.com", latitude=13.01, longitude=80.27, radius=5
    )
    outsider_token, _outsider = register_user(client, "customer", "chat-outsider@example.com")
    with test_session_factory() as db:
        db.get(User, technician["id"]).technician_status = "approved"
        db.commit()

    created = client.post(
        "/requests",
        data={
            "appliance_category": "washing_machine",
            "symptom": "not_draining",
            "description": "Water remains inside after the wash cycle.",
            "brand": "Sample",
            "age_years": 4,
            "address": "12 Garden Street",
            "area": "North",
            "district": "Chennai",
            "town": "Chennai",
            "latitude": 13.0,
            "longitude": 80.27,
            "technician_id": technician["id"],
        },
        headers=auth(customer_token),
    )
    assert created.status_code == 201, created.text
    repair = created.json()
    assert repair["district"] == "Chennai"
    assert repair["latitude"] == 13.0
    assert repair["contact_details_available"] is True
    saved_customer = client.get("/auth/me", headers=auth(customer_token)).json()
    assert saved_customer["district"] == "Chennai"
    assert saved_customer["town"] == "Chennai"
    assert saved_customer["longitude"] == 80.27

    conversations = client.get("/conversations", headers=auth(customer_token))
    assert conversations.status_code == 200
    assert len(conversations.json()) == 1
    conversation_id = conversations.json()[0]["id"]
    assert conversations.json()[0]["unread_count"] == 0
    technician_inbox = client.get("/conversations", headers=auth(technician_token))
    assert technician_inbox.json()[0]["unread_count"] == 1

    messages = client.get(
        f"/conversations/{conversation_id}/messages",
        headers=auth(technician_token),
    )
    assert messages.status_code == 200
    assert messages.json()[0]["kind"] == "request_summary"
    assert "not_draining" in messages.json()[0]["body"]
    assert client.get(
        f"/conversations/{conversation_id}/messages",
        headers=auth(outsider_token),
    ).status_code == 404
    assert client.post(
        f"/conversations/{conversation_id}/messages",
        json={"body": "Hello"},
        headers=auth(outsider_token),
    ).status_code == 404

    before_accept = client.get(
        f"/repairs/{repair['id']}",
        headers=auth(technician_token),
    ).json()
    assert before_accept["address"] is None
    assert before_accept["customer_phone"] is None
    accepted = client.post(f"/repairs/{repair['id']}/accept", headers=auth(technician_token))
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["address"] == "12 Garden Street"
    assert accepted.json()["customer_phone"] == "+91-9000000000"

    sent = client.post(
        f"/conversations/{conversation_id}/messages",
        json={"body": "I can inspect the washer this week."},
        headers=auth(technician_token),
    )
    assert sent.status_code == 201
    assert client.get("/conversations", headers=auth(customer_token)).json()[0]["unread_count"] == 1
    proposal = client.post(
        f"/conversations/{conversation_id}/appointment",
        json={"appointment_time": (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()},
        headers=auth(technician_token),
    )
    assert proposal.status_code == 200, proposal.text
    assert proposal.json()["message"]["kind"] == "appointment"
    thread = client.get(
        f"/conversations/{conversation_id}/messages",
        headers=auth(customer_token),
    )
    assert thread.status_code == 200
    assert any(item["kind"] == "appointment" for item in thread.json())


def test_district_catalog_contains_tamil_nadu_and_is_extendable(client):
    catalog = client.get("/locations/districts")
    assert catalog.status_code == 200
    state = next(item for item in catalog.json()["states"] if item["name"] == "Tamil Nadu")
    chennai = next(item for item in state["districts"] if item["name"] == "Chennai")
    assert chennai["towns"][0]["latitude"] == 13.0827


def test_symptom_suggestion_is_available_only_to_technicians(client, test_session_factory, monkeypatch):
    from app.models import User

    customer_token, _customer = register_user(client, "customer", "symptom-customer@example.com")
    technician, technician_token = register_technician(
        client, "symptom-tech@example.com", latitude=13.01, longitude=80.27, radius=5
    )
    with test_session_factory() as db:
        db.get(User, technician["id"]).technician_status = "approved"
        db.commit()
    request = client.post(
        "/repairs",
        data={
            "appliance_category": "washing_machine",
            "symptom": "not_draining",
            "description": "Water remains inside after the wash cycle.",
            "address": "12 Garden Street",
            "area": "North",
        },
        headers=auth(customer_token),
    )
    assert request.status_code == 201
    payload = {"request_id": request.json()["id"]}
    assert client.post("/ai/symptom", json=payload, headers=auth(customer_token)).status_code == 403
    monkeypatch.setattr(
        "app.routers.ai.predict_symptom",
        lambda _text: {"available": True, "label": "not_draining", "confidence": 0.9, "top_3": []},
    )
    suggested = client.post("/ai/symptom", json=payload, headers=auth(technician_token))
    assert suggested.status_code == 200
    assert suggested.json()["suggested_symptom"] == "not_draining"
