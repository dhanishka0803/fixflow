from .conftest import register_user
from app.models import RepairRecord, RepairRequest, User
from app.security import hash_password


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def create_admin(client, test_session_factory):
    email = "stage5-admin@example.com"
    with test_session_factory() as db:
        db.add(
            User(
                name="Stage Five Admin",
                email=email,
                password_hash=hash_password("StageFiveAdminPassword123"),
                role="admin",
                is_active=True,
            )
        )
        db.commit()
    response = client.post(
        "/auth/login",
        json={"email": email, "password": "StageFiveAdminPassword123"},
    )
    assert response.status_code == 200
    return response.json()["access_token"]


def test_admin_views_requests_and_deactivates_users(client, test_session_factory):
    admin_token = create_admin(client, test_session_factory)
    customer_token, customer = register_user(client, "customer", "stage5-deactivate@example.com")
    _technician_token, technician = register_user(
        client, "technician", "stage5-approve@example.com", area="North"
    )

    created = client.post(
        "/repairs",
        data={
            "appliance_category": "washing_machine",
            "symptom": "not_draining",
            "description": "Water stays in the drum after the wash.",
            "address": "Private Admin Address",
            "area": "North",
        },
        headers=auth(customer_token),
    )
    assert created.status_code == 201
    request_id = created.json()["id"]

    admin_headers = auth(admin_token)
    assert client.get("/admin/repair-requests", headers=admin_headers).json()[0]["id"] == request_id
    assert client.get(
        "/admin/repair-requests", headers=auth(customer_token)
    ).status_code == 403

    # Technicians are active immediately — no pending approval needed
    me = client.get("/auth/me", headers=auth(_technician_token)).json()
    assert me["role"] == "technician"
    assert me["is_active"] is True

    deactivated = client.patch(
        f"/admin/users/{customer['id']}/active",
        params={"active": "false"},
        headers=admin_headers,
    )
    assert deactivated.status_code == 200
    assert deactivated.json()["is_active"] is False
    assert client.get("/auth/me", headers=auth(customer_token)).status_code == 401
    assert client.post(
        "/auth/login",
        json={"email": customer["email"], "password": "StrongPassword123"},
    ).status_code == 401
    admin_id = client.get("/auth/me", headers=admin_headers).json()["id"]
    assert client.patch(
        f"/admin/users/{admin_id}/active",
        params={"active": "false"},
        headers=admin_headers,
    ).status_code == 409


def test_admin_part_catalogue_and_technician_repair_record_flow(client, test_session_factory):
    admin_token = create_admin(client, test_session_factory)
    customer_token, customer = register_user(client, "customer", "stage5-part-owner@example.com")
    technician_token, technician = register_user(
        client, "technician", "stage5-part-tech@example.com", area="North"
    )
    admin_headers = auth(admin_token)

    part_payload = {
        "name": "Drain pump",
        "part_number": "PUMP-123",
        "brand": "Acme",
        "model": "Wash-2",
        "appliance_category": "washing_machine",
        "description": "Catalogue-listed replacement pump.",
    }
    part_response = client.post("/admin/parts", json=part_payload, headers=admin_headers)
    assert part_response.status_code == 201, part_response.text
    part_id = part_response.json()["id"]
    assert client.put(
        f"/admin/parts/{part_id}",
        json={**part_payload, "name": "Drain pump assembly"},
        headers=admin_headers,
    ).json()["name"] == "Drain pump assembly"
    assert client.post("/admin/parts", json=part_payload, headers=admin_headers).status_code == 409
    brand_only = client.post(
        "/admin/parts",
        json={**part_payload, "part_number": "PUMP-124", "model": "Different model"},
        headers=admin_headers,
    )
    different_brand = client.post(
        "/admin/parts",
        json={**part_payload, "part_number": "PUMP-125", "brand": "Other brand", "model": "Other model"},
        headers=admin_headers,
    )
    wrong_category = client.post(
        "/admin/parts",
        json={**part_payload, "part_number": "PUMP-126", "appliance_category": "refrigerator"},
        headers=admin_headers,
    )
    assert all(result.status_code == 201 for result in (brand_only, different_brand, wrong_category))

    request = client.post(
        "/repairs",
        data={
            "appliance_category": "washing_machine",
            "brand": "Acme",
            "model": "Wash-2",
            "symptom": "not_draining",
            "description": "Water remains inside after the wash.",
            "address": "15 Test Road",
            "area": "North",
        },
        headers=auth(customer_token),
    )
    assert request.status_code == 201, request.text
    request_id = request.json()["id"]
    technician_headers = auth(technician_token)

    search = client.get(
        "/parts/search",
        params={"query": "PUMP-123", "repair_id": request_id},
        headers=technician_headers,
    )
    assert search.status_code == 200
    assert search.json()[0]["compatibility"] == "Confirmed by catalogue data"
    compatibility = {
        item["part_number"]: item["compatibility"]
        for item in client.get(
            "/parts/search?query=PUMP&repair_id=" + str(request_id),
            headers=technician_headers,
        ).json()
    }
    assert compatibility["PUMP-124"] == "Potential match, requires verification"
    assert compatibility["PUMP-125"] == "Insufficient information"
    assert compatibility["PUMP-126"] == "Insufficient information"
    assert client.get(
        "/parts/search?query=pump&repair_id=999", headers=technician_headers
    ).status_code == 404

    assert client.post(f"/repairs/{request_id}/accept", headers=technician_headers).status_code == 200
    assert client.patch(
        f"/repairs/{request_id}/status",
        data={"status": "in_progress"},
        headers=technician_headers,
    ).status_code == 200
    completed = client.patch(
        f"/repairs/{request_id}/status",
        data={
            "status": "completed",
            "diagnosis": "Pump was obstructed.",
            "work_performed": "Cleared obstruction and tested.",
            "parts_used": "One catalogue pump",
            "labor_cost": "25",
            "parts_cost": "40",
            "customer_notes": "Cycle test completed.",
            "warranty_days": "90",
            "part_selections": f'[{{"part_id": {part_id}, "quantity": 1}}]',
        },
        headers=technician_headers,
    )
    assert completed.status_code == 200, completed.text
    assert completed.json()["record"]["parts"][0]["part_number"] == "PUMP-123"
    assert completed.json()["record"]["parts"][0]["compatibility"] == "Confirmed by catalogue data"

    owner_detail = client.get(f"/repairs/{request_id}", headers=auth(customer_token))
    assert owner_detail.status_code == 200
    assert owner_detail.json()["record"]["parts"][0]["quantity"] == 1
    with test_session_factory() as db:
        assert db.query(RepairRecord).filter_by(repair_id=request_id).one().parts
        assert db.get(RepairRequest, request_id).customer_id == customer["id"]
