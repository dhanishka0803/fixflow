import json

from app.ml import image_classifier, symptom_classifier
from app.models import AIAnalysis, Feedback, RepairRecord, RepairRequest, User

from .conftest import register_user


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def create_repair(client, token, description="The washer stops before the spin cycle."):
    response = client.post(
        "/repairs",
        data={
            "appliance_category": "washing_machine",
            "brand": "Acme",
            "model": "Wash-1",
            "symptom": "not_spinning",
            "description": description,
            "address": "14 Garden Lane",
            "area": "North",
        },
        headers=auth(token),
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


def test_ai_analysis_is_persisted_and_only_visible_to_owner(
    client, test_session_factory, monkeypatch
):
    customer_token, customer = register_user(client, "customer", "ai-owner@example.com")
    stranger_token, _stranger = register_user(client, "customer", "ai-stranger@example.com")
    request_id = create_repair(client, customer_token)
    monkeypatch.setattr(
        "app.routers.ai.predict_symptom",
        lambda _text: {
            "available": True,
            "label": "not_draining",
            "confidence": 0.85,
            "top_3": [{"label": "not_spinning", "confidence": 0.85}],
        },
    )
    monkeypatch.setattr("app.routers.ai.predict_image", lambda _path: {"available": False})

    response = client.post(f"/ai/analyze/{request_id}", headers=auth(customer_token))
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["available"] is True
    assert result["symptom_analysis"]["available"] is False
    assert "technician-only" in result["symptom_analysis"]["message"]
    assert result["observed"]["description"] == "The washer stops before the spin cycle."
    assert result["disclaimer"] == (
        "AI suggestions are preliminary. A qualified technician must verify the actual fault."
    )
    assert any("unplug" in check.lower() for check in result["safe_checks"])

    with test_session_factory() as db:
        saved = db.query(AIAnalysis).filter_by(repair_id=request_id).one()
        assert json.loads(saved.observed)["reported_symptom"] == "not_spinning"
        assert db.get(User, customer["id"]) is not None

    latest = client.get(f"/ai/analysis/{request_id}", headers=auth(customer_token))
    assert latest.status_code == 200
    assert latest.json()["id"] == result["id"]
    assert latest.json()["symptom_analysis"]["available"] is False
    assert client.get(f"/ai/analysis/{request_id}", headers=auth(stranger_token)).status_code == 404
    assert client.post(f"/ai/analyze/{request_id}", headers=auth(stranger_token)).status_code == 404


def test_similar_cases_use_only_completed_repairs_and_return_anonymized_results(
    client, test_session_factory
):
    customer_token, customer = register_user(client, "customer", "ai-cases@example.com")
    with test_session_factory() as db:
        previous = RepairRequest(
            customer_id=customer["id"],
            appliance_category="washing_machine",
            brand="Acme",
            symptom="not_draining",
            description="Water does not drain from the washer drum after the wash.",
            photo_paths="[]",
            address="Private Previous Address",
            area="North",
            status="completed",
        )
        db.add(previous)
        db.flush()
        db.add(
            RepairRecord(
                repair_id=previous.id,
                technician_id=customer["id"],
                diagnosis="Drain hose was obstructed.",
                work_performed="Cleared the obstruction and tested the drain cycle.",
                parts_used="None",
                labor_cost=0,
                parts_cost=0,
                customer_notes="",
                warranty_days=0,
            )
        )
        db.commit()

    request_id = create_repair(client, customer_token, "Water does not drain from my washer.")
    tech_token, tech = register_user(client, "technician", "ai-cases-tech@example.com", area="North")
    with test_session_factory() as db:
        db.get(User, tech["id"]).technician_status = "approved"
        db.commit()
    customer_response = client.get(f"/ai/similar-cases/{request_id}", headers=auth(customer_token))
    assert customer_response.status_code == 200
    assert len(customer_response.json()["cases"]) == 1
    response = client.get(f"/ai/similar-cases/{request_id}", headers=auth(tech_token))
    assert response.status_code == 200, response.text
    cases = response.json()["cases"]
    assert len(cases) == 1
    assert cases[0]["case_reference"] == "Completed repair case 1"
    assert "drain" in cases[0]["matched_words"]
    assert cases[0]["similarity"] > 0
    assert "Private Previous Address" not in response.text
    assert "request_id" not in cases[0]


def test_similar_cases_never_cross_appliance_categories(client, test_session_factory):
    customer_token, customer = register_user(client, "customer", "ai-category-filter@example.com")
    with test_session_factory() as db:
        for category, symptom, description in (
            ("washing_machine", "not_draining", "Water will not drain from the washer."),
            ("television", "no_picture", "Water will not drain from the washer screen."),
        ):
            previous = RepairRequest(
                customer_id=customer["id"],
                appliance_category=category,
                brand="Acme",
                symptom=symptom,
                description=description,
                photo_paths="[]",
                address="Private Address",
                area="North",
                status="completed",
            )
            db.add(previous)
            db.flush()
            db.add(RepairRecord(
                repair_id=previous.id,
                technician_id=customer["id"],
                diagnosis=f"{category} diagnosis",
                work_performed="Recorded repair",
                labor_cost=0,
                parts_cost=0,
                warranty_days=0,
            ))
        db.commit()
    request_id = create_repair(client, customer_token, "Water will not drain from my washer.")
    technician_token, technician = register_user(client, "technician", "ai-category-tech@example.com")
    with test_session_factory() as db:
        db.get(User, technician["id"]).technician_status = "approved"
        db.commit()
    response = client.get(f"/ai/similar-cases/{request_id}", headers=auth(technician_token))
    assert response.status_code == 200, response.text
    assert all(case["appliance_category"] == "washing_machine" for case in response.json()["cases"])


def test_customer_history_matches_are_private_to_customer_and_same_model(
    client, test_session_factory
):
    customer_token, customer = register_user(client, "customer", "repair-history-owner@example.com")
    stranger_token, _stranger = register_user(client, "customer", "repair-history-stranger@example.com")
    with test_session_factory() as db:
        db.add_all([
            RepairRequest(
                customer_id=customer["id"],
                appliance_category="washing_machine",
                brand="Acme",
                model="Wash-1",
                symptom="not_draining",
                description="Water remains in the washer after the cycle.",
                photo_paths="[]",
                address="Private address",
                area="North",
                status="completed",
            ),
            RepairRequest(
                customer_id=customer["id"],
                appliance_category="washing_machine",
                brand="Acme",
                model="Different-model",
                symptom="not_draining",
                description="Washer is not draining.",
                photo_paths="[]",
                address="Private address",
                area="North",
                status="completed",
            ),
        ])
        db.commit()
    request_id = create_repair(client, customer_token, "Water remains after my washer cycle.")
    matches = client.get(f"/repairs/{request_id}/history-matches", headers=auth(customer_token))
    assert matches.status_code == 200, matches.text
    assert len(matches.json()["matches"]) == 1
    assert matches.json()["matches"][0]["appliance_category"] == "washing_machine"
    assert "Private address" not in matches.text
    assert client.get(f"/repairs/{request_id}/history-matches", headers=auth(stranger_token)).status_code == 404


def test_repair_patterns_report_insufficient_real_data(client):
    _customer_token, _customer = register_user(client, "customer", "ai-pattern-customer@example.com")
    technician_token, technician = register_user(client, "technician", "ai-pattern-tech@example.com")
    response = client.get(
        "/ai/repair-patterns",
        params={"appliance_category": "washing_machine"},
        headers=auth(technician_token),
    )
    assert response.status_code == 200, response.text
    assert response.json()["available"] is False
    assert response.json()["completed_case_count"] == 0
    assert response.json()["clusters"] == []


def test_technician_skill_intelligence_uses_category_specific_records(
    client, test_session_factory
):
    customer_token, customer = register_user(client, "customer", "skill-customer@example.com")
    technician_token, technician = register_user(client, "technician", "skill-tech@example.com")
    with test_session_factory() as db:
        tech = db.get(User, technician["id"])
        tech.experience_years = 6
        tech.appliances = ["washing_machine"]
        request = RepairRequest(
            customer_id=customer["id"],
            assigned_technician_id=technician["id"],
            appliance_category="washing_machine",
            brand="Acme",
            symptom="not_draining",
            description="Water remains after washing.",
            photo_paths="[]",
            address="Private address",
            area="North",
            status="completed",
        )
        db.add(request)
        db.flush()
        db.add(Feedback(
            repair_id=request.id,
            customer_id=customer["id"],
            technician_id=technician["id"],
            rating=4,
            comment="Good work",
        ))
        db.commit()
    response = client.get(
        "/technicians/me/skill-intelligence",
        headers=auth(technician_token),
    )
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["declared_experience_years"] == 6
    washing_machine = next(
        item for item in result["categories"]
        if item["appliance_category"] == "washing_machine"
    )
    assert washing_machine["completed_repairs"] == 1
    assert washing_machine["feedback_count"] == 1
    assert washing_machine["average_rating"] == 4
    assert washing_machine["evidence_sufficient_for_trend"] is False
    assert client.get(
        "/technicians/me/skill-intelligence",
        headers=auth(customer_token),
    ).status_code == 403


def test_similar_case_search_is_capped_at_three_real_records(client, test_session_factory):
    customer_token, customer = register_user(client, "customer", "ai-top-three@example.com")
    diagnoses = {f"Diagnosis {index}" for index in range(4)}
    with test_session_factory() as db:
        for index, diagnosis in enumerate(diagnoses):
            previous = RepairRequest(
                customer_id=customer["id"],
                appliance_category="washing_machine",
                brand="Acme",
                symptom="not_draining",
                description=f"Water will not drain from the washer after cycle {index}.",
                photo_paths="[]",
                address=f"Private Address {index}",
                area="North",
                status="completed",
            )
            db.add(previous)
            db.flush()
            db.add(
                RepairRecord(
                    repair_id=previous.id,
                    technician_id=customer["id"],
                    diagnosis=diagnosis,
                    work_performed=f"Completed recorded repair {index}.",
                    labor_cost=0,
                    parts_cost=0,
                    warranty_days=0,
                )
            )
        db.commit()

    request_id = create_repair(client, customer_token, "Water will not drain from my washer.")
    tech_token, tech = register_user(client, "technician", "ai-top-three-tech@example.com", area="North")
    with test_session_factory() as db:
        db.get(User, tech["id"]).technician_status = "approved"
        db.commit()
    response = client.get(f"/ai/similar-cases/{request_id}", headers=auth(tech_token))
    assert response.status_code == 200, response.text
    cases = response.json()["cases"]
    assert len(cases) == 3
    assert all(case["diagnosis"] in diagnoses for case in cases)
    assert all(case["similarity"] > 0 for case in cases)


def test_missing_models_are_unavailable_and_image_confidence_is_thresholded(
    monkeypatch, tmp_path
):
    monkeypatch.setattr(symptom_classifier, "MODEL_PATH", tmp_path / "missing.joblib")
    symptom_classifier._load_model.cache_clear()
    assert symptom_classifier.predict("The washer will not drain") == {"available": False}

    monkeypatch.setattr(image_classifier, "MODEL_PATH", tmp_path / "missing.pth")
    assert image_classifier.predict(tmp_path / "missing.png") == {"available": False}
    assert image_classifier.confidence_label("washing_machine", 0.59) == "uncertain"
    assert image_classifier.confidence_label("washing_machine", 0.6) == "washing_machine"


def test_technician_similar_cases_obey_area_and_approval_rules(
    client, test_session_factory
):
    customer_token, _customer = register_user(client, "customer", "ai-area-customer@example.com")
    in_area_token, in_area = register_user(client, "technician", "ai-area-tech@example.com", area="North")
    outside_area_token, outside_area = register_user(
        client, "technician", "ai-other-area-tech@example.com", area="South"
    )
    with test_session_factory() as db:
        db.get(User, in_area["id"]).technician_status = "approved"
        db.get(User, outside_area["id"]).technician_status = "approved"
        db.commit()

    request_id = create_repair(client, customer_token)
    assert client.get(
        f"/ai/similar-cases/{request_id}", headers=auth(in_area_token)
    ).status_code == 200
    assert client.get(
        f"/ai/similar-cases/{request_id}", headers=auth(outside_area_token)
    ).status_code == 404
