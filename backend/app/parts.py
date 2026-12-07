from .models import RepairRequest, SparePart

CONFIRMED = "Confirmed by catalogue data"
POTENTIAL = "Potential match, requires verification"
INSUFFICIENT = "Insufficient information"


def compatibility_for(part: SparePart, repair: RepairRequest | None) -> str:
    if not repair:
        return INSUFFICIENT
    if part.appliance_category != repair.appliance_category:
        return INSUFFICIENT
    requested_model = (repair.model or "").strip()
    if requested_model and requested_model.casefold() == part.model.strip().casefold():
        return CONFIRMED
    requested_brand = (repair.brand or "").strip()
    if requested_brand and requested_brand.casefold() == part.brand.strip().casefold():
        return POTENTIAL
    return INSUFFICIENT
