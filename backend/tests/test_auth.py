from urllib.parse import parse_qs, urlparse

from .conftest import register_user


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def test_customer_registration_login_and_token_identity(client):
    registration = client.post(
        "/auth/register",
        json={
            "name": "Stage Five Customer",
            "email": "stage-five-customer@example.com",
            "password": "StrongPassword123",
            "role": "customer",
        },
    )
    assert registration.status_code == 201
    assert registration.json()["role"] == "customer"

    login = client.post(
        "/auth/login",
        json={"email": "stage-five-customer@example.com", "password": "StrongPassword123"},
    )
    assert login.status_code == 200
    assert client.get("/auth/me", headers=auth(login.json()["access_token"])).json()["email"] == (
        "stage-five-customer@example.com"
    )
    assert client.post(
        "/auth/login",
        json={"email": "stage-five-customer@example.com", "password": "incorrect-password"},
    ).status_code == 401
    assert client.get("/auth/me").status_code == 401


def test_login_normalizes_email_case_and_whitespace(client):
    register_user(client, "customer", "normalized-email@example.com")
    login = client.post(
        "/auth/login",
        json={"email": "  NORMALIZED-EMAIL@EXAMPLE.COM  ", "password": "StrongPassword123"},
    )
    assert login.status_code == 200


def test_password_reset_email_and_single_use_token(client, monkeypatch):
    register_user(client, "customer", "password-reset@example.com")
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SMTP_FROM_EMAIL", "no-reply@example.com")
    sent = {}

    def capture_email(email, link):
        sent.update(email=email, link=link)

    monkeypatch.setattr("app.routers.auth.send_password_reset_email", capture_email)
    requested = client.post("/auth/forgot-password", json={"email": "PASSWORD-RESET@example.com"})
    assert requested.status_code == 200
    assert sent["email"] == "password-reset@example.com"

    token = parse_qs(urlparse(sent["link"]).query)["token"][0]
    changed = client.post(
        "/auth/reset-password",
        json={"token": token, "password": "NewStrongPassword456"},
    )
    assert changed.status_code == 200
    assert client.post(
        "/auth/login",
        json={"email": "password-reset@example.com", "password": "NewStrongPassword456"},
    ).status_code == 200
    assert client.post(
        "/auth/reset-password",
        json={"token": token, "password": "AnotherStrongPassword789"},
    ).status_code == 400


def test_password_reset_unknown_email_does_not_disclose_account(client, monkeypatch):
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SMTP_FROM_EMAIL", "no-reply@example.com")
    sent = []
    monkeypatch.setattr("app.routers.auth.send_password_reset_email", lambda *_args: sent.append(True))
    response = client.post("/auth/forgot-password", json={"email": "unknown@example.com"})
    assert response.status_code == 200
    assert response.json()["message"] == (
        "If an active account exists for that email, a reset link has been sent."
    )
    assert sent == []


def test_password_reset_reports_missing_smtp_configuration(client, monkeypatch):
    monkeypatch.setenv("SMTP_HOST", "")
    monkeypatch.setenv("SMTP_FROM_EMAIL", "")
    unknown = client.post("/auth/forgot-password", json={"email": "unknown@example.com"})
    assert unknown.status_code == 503
    assert "SMTP_HOST" in unknown.json()["detail"]


def test_role_access_is_enforced_for_customer_and_pending_technician(client):
    customer_token, _customer = register_user(client, "customer", "stage5-role-customer@example.com")
    pending_token, _technician = register_user(
        client, "technician", "stage5-pending-tech@example.com"
    )

    assert client.get("/admin/users", headers=auth(customer_token)).status_code == 403
    assert client.get("/repairs/technician", headers=auth(customer_token)).status_code == 403
    assert client.get("/admin/users", headers=auth(pending_token)).status_code == 403
    assert client.get("/repairs/technician", headers=auth(pending_token)).status_code == 403


def test_request_creation_is_authenticated_and_persisted(client):
    customer_token, _customer = register_user(client, "customer", "stage5-request-owner@example.com")
    submitted = client.post(
        "/repairs",
        data={
            "appliance_category": "washing_machine",
            "symptom": "not_draining",
            "description": "Water remains inside after the wash.",
            "address": "5 Sample Lane",
            "area": "North",
        },
        headers=auth(customer_token),
    )
    assert submitted.status_code == 201, submitted.text
    request_id = submitted.json()["id"]
    assert submitted.json()["status"] == "submitted"
    assert submitted.json()["history"][0]["status"] == "submitted"
    stored = client.get("/repairs/my-requests", headers=auth(customer_token))
    assert stored.status_code == 200
    assert stored.json()[0]["id"] == request_id

    anonymous = client.post(
        "/repairs",
        data={
            "appliance_category": "washing_machine",
            "symptom": "not_draining",
            "description": "Water remains inside after the wash.",
            "address": "5 Sample Lane",
            "area": "North",
        },
    )
    assert anonymous.status_code == 401
