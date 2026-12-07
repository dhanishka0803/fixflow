from io import BytesIO
from datetime import datetime, timedelta, timezone

from PIL import Image

from .conftest import register_user


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def create_request(client, customer_token, **overrides):
    fields = {
        "appliance_category": "washing_machine",
        "brand": "Acme",
        "model": "Wash-2",
        "age_years": "4",
        "symptom": "not_spinning",
        "description": "The washing machine stops before the spin cycle.",
        "address": "14 Garden Lane",
        "area": "North",
    }
    fields.update(overrides)
    return client.post("/repairs", data=fields, headers=auth(customer_token))


def test_customer_technician_workflow_and_ownership(client, test_session_factory):
    customer_token, customer = register_user(client, "customer", "customer@example.com")
    outsider_token, _outsider = register_user(client, "customer", "review-outsider@example.com")
    technician_token, technician = register_user(client, "technician", "tech@example.com")

    from app.models import User

    with test_session_factory() as db:
        db_user = db.get(User, technician["id"])
        db_user.technician_status = "approved"
        db.commit()

    headers = auth(technician_token)
    me = client.get("/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["technician_status"] == "approved"

    response = create_request(
        client,
        customer_token,
        assigned_technician_id=str(technician["id"]),
    )
    assert response.status_code == 201, response.text
    repair = response.json()
    repair_id = repair["id"]
    assert repair["status"] == "submitted"
    assert repair["appliance_category"] == "washing_machine"
    assert repair["history"][0]["status"] == "submitted"

    listing = client.get("/repairs/technician?status=new", headers=headers)
    assert listing.status_code == 200
    assert [entry["id"] for entry in listing.json()] == [repair_id]
    detail = client.get(f"/repairs/{repair_id}", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["address"] is None
    assert detail.json()["customer_phone"] is None

    accepted = client.post(f"/repairs/{repair_id}/accept", headers=headers)
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["status"] == "accepted"
    assert accepted.json()["assigned_technician_id"] == technician["id"]
    assert accepted.json()["address"] == "14 Garden Lane"

    appointment = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
    scheduled = client.patch(
        f"/repairs/{repair_id}/status",
        data={"status": "scheduled", "appointment_time": appointment, "note": "Time proposed."},
        headers=headers,
    )
    assert scheduled.status_code == 200, scheduled.text
    assert scheduled.json()["status"] == "scheduled"
    assert scheduled.json()["history"][-1]["note"] == "Time proposed."

    started = client.patch(
        f"/repairs/{repair_id}/status",
        data={"status": "in_progress", "note": "Inspection started."},
        headers=headers,
    )
    assert started.status_code == 200, started.text

    missing_record = client.patch(
        f"/repairs/{repair_id}/status",
        data={"status": "completed"},
        headers=headers,
    )
    assert missing_record.status_code == 422
    still_in_progress = client.get(
        f"/repairs/{repair_id}",
        headers=auth(customer_token),
    )
    assert still_in_progress.json()["status"] == "in_progress"
    assert client.get(f"/repairs/{repair_id}", headers=auth(customer_token)).status_code == 200

    completed = client.patch(
        f"/repairs/{repair_id}/status",
        data={
            "status": "completed",
            "diagnosis": "Drive belt had slipped.",
            "work_performed": "Re-seated and tested the drive belt.",
            "parts_used": "Replacement drive belt",
            "labor_cost": "45.00",
            "parts_cost": "18.50",
            "customer_notes": "Please contact the service desk for follow-up.",
            "warranty_days": "90",
        },
        headers=headers,
    )
    assert completed.status_code == 200, completed.text
    assert completed.json()["status"] == "completed"
    assert completed.json()["record"]["warranty_days"] == 90
    assert [event["status"] for event in completed.json()["history"]] == [
        "submitted",
        "accepted",
        "scheduled",
        "in_progress",
        "completed",
    ]

    empty_profile = client.get(
        f"/technicians/{technician['id']}/profile",
        headers=auth(customer_token),
    )
    assert empty_profile.status_code == 200
    assert empty_profile.json()["avg_rating"] is None
    assert empty_profile.json()["review_count"] == 0
    assert empty_profile.json()["rating_distribution"] == {
        "1": 0, "2": 0, "3": 0, "4": 0, "5": 0,
    }

    review_payload = {
        "rating": 5,
        "title": "Prompt and careful",
        "comment": "The repair was completed carefully and on time.",
        "experience_category": "washing_machine",
    }
    review = client.post(
        f"/repairs/{repair_id}/feedback",
        json=review_payload,
        headers=auth(customer_token),
    )
    assert review.status_code == 201, review.text
    assert review.json()["technician_id"] == technician["id"]
    assert review.json()["title"] == review_payload["title"]
    assert review.json()["experience_category"] == "washing_machine"
    assert client.post(
        f"/repairs/{repair_id}/feedback",
        json=review_payload,
        headers=auth(customer_token),
    ).status_code == 409
    assert client.post(
        f"/repairs/{repair_id}/feedback",
        json={**review_payload, "rating": 6},
        headers=auth(customer_token),
    ).status_code == 422
    assert client.post(
        f"/repairs/{repair_id}/feedback",
        json=review_payload,
        headers=auth(outsider_token),
    ).status_code == 404
    assert client.post(
        f"/repairs/{repair_id}/feedback",
        json=review_payload,
        headers=headers,
    ).status_code == 403

    profile = client.get(
        f"/technicians/{technician['id']}/profile",
        headers=auth(customer_token),
    )
    assert profile.status_code == 200
    assert profile.json()["avg_rating"] == 5
    assert profile.json()["review_count"] == 1
    assert profile.json()["rating_distribution"]["5"] == 1
    assert profile.json()["reviews"][0]["comment"] == review_payload["comment"]

    dashboard = client.get("/technicians/me/feedback", headers=headers)
    assert dashboard.status_code == 200, dashboard.text
    assert dashboard.json()["avg_rating"] == profile.json()["avg_rating"]
    assert dashboard.json()["review_count"] == profile.json()["review_count"]
    assert dashboard.json()["rating_distribution"] == profile.json()["rating_distribution"]
    assert dashboard.json()["reviews"][0]["id"] == profile.json()["reviews"][0]["id"]


def test_only_owner_customer_and_assigned_technician_can_access_or_update(client, test_session_factory):
    owner_token, _owner = register_user(client, "customer", "owner@example.com")
    stranger_token, _stranger = register_user(client, "customer", "stranger@example.com")
    tech_token, tech = register_user(client, "technician", "approved@example.com")
    second_token, _second = register_user(client, "technician", "second@example.com")

    from app.models import User

    with test_session_factory() as db:
        db.get(User, tech["id"]).technician_status = "approved"
        db.get(User, _second["id"]).technician_status = "approved"
        db.commit()

    created = create_request(client, owner_token)
    assert created.status_code == 201
    repair_id = created.json()["id"]
    assert client.get(f"/repairs/{repair_id}", headers=auth(stranger_token)).status_code == 404

    accepted = client.post(f"/repairs/{repair_id}/accept", headers=auth(tech_token))
    assert accepted.status_code == 200
    second_headers = auth(second_token)
    assert client.get(f"/repairs/{repair_id}", headers=second_headers).status_code == 404
    forbidden_update = client.patch(
        f"/repairs/{repair_id}/status",
        data={"status": "in_progress"},
        headers=second_headers,
    )
    assert forbidden_update.status_code == 404
    assert client.get("/repairs/technician", headers=auth(owner_token)).status_code == 403


def test_area_matching_and_technician_decline(client, test_session_factory):
    customer_token, _customer = register_user(client, "customer", "area-customer@example.com")
    tech_token, tech = register_user(client, "technician", "north-tech@example.com", area="North")
    other_token, _other = register_user(client, "technician", "south-tech@example.com", area="South")

    from app.models import User

    with test_session_factory() as db:
        db.get(User, tech["id"]).technician_status = "approved"
        db.get(User, _other["id"]).technician_status = "approved"
        db.commit()

    repair_id = create_request(client, customer_token).json()["id"]
    assert [item["id"] for item in client.get("/repairs/technician?status=new", headers=auth(tech_token)).json()] == [repair_id]
    assert client.get("/repairs/technician?status=new", headers=auth(other_token)).json() == []
    client.post(f"/repairs/{repair_id}/accept", headers=auth(tech_token))
    declined = client.post(f"/repairs/{repair_id}/decline", headers=auth(tech_token))
    assert declined.status_code == 200
    assert client.get("/repairs/technician?status=new", headers=auth(tech_token)).json() == []
    assert client.get(f"/repairs/{repair_id}", headers=auth(customer_token)).json()["history"][-1]["status"] == "declined"


def test_uploaded_photo_is_private_to_request_participants(client):
    from app.routers.repairs import UPLOAD_DIR

    customer_token, _customer = register_user(client, "customer", "photo-owner@example.com")
    stranger_token, _stranger = register_user(client, "customer", "photo-stranger@example.com")
    image = Image.new("RGB", (4, 4), color="green")
    buffer = BytesIO()
    image.save(buffer, format="PNG")

    response = client.post(
        "/repairs",
        data={
            "appliance_category": "washing_machine",
            "symptom": "noisy",
            "description": "The washing machine makes a loud sound.",
            "address": "12 Test Road",
            "area": "North",
        },
        files=[("photos", ("washer.png", buffer.getvalue(), "image/png"))],
        headers=auth(customer_token),
    )
    assert response.status_code == 201, response.text
    repair = response.json()
    photo_url = repair["photos"][0]
    try:
        assert client.get(photo_url, headers=auth(customer_token)).status_code == 200
        assert client.get(photo_url, headers=auth(stranger_token)).status_code == 404
        assert client.get(photo_url).status_code == 401
    finally:
        (UPLOAD_DIR / photo_url.rsplit("/", 1)[-1]).unlink(missing_ok=True)
