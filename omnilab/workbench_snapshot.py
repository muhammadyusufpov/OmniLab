"""Validate saved workbench facts without deriving chemistry from display data."""

import math

LESSON_STATE_KEYS = {"measuredGlassware:v1", "manualGlassware:v1", "physicalTools:v1",
                     "experimentalApparatus:v1", "measurementInstruments:v1"}


def _quantity(value, unit, maximum=None):
    if not isinstance(value, dict) or set(value) != {"value", "unit", "evidence"}:
        return False
    if value["unit"] != unit or value["evidence"] not in {"measured", "calculated", "reference", "unknown"}:
        return False
    number = value["value"]
    if number is None:
        return value["evidence"] == "unknown"
    minimum = -273.15 if unit == "°C" else 0
    return (type(number) in (int, float) and math.isfinite(number) and number >= minimum
            and (maximum is None or number <= maximum) and value["evidence"] != "unknown")


def validate_workbench(model, chemical_ids):
    """Raise ValueError for malformed or invented saved values."""
    if not isinstance(model, dict) or not {"version", "vessels", "selectedVesselId", "equipment"} <= set(model) \
            or set(model) - {"version", "vessels", "selectedVesselId", "equipment", "lessons"}:
        raise ValueError("Invalid workbench state.")
    lessons = model.get("lessons", {})
    if not isinstance(lessons, dict) or any(key not in LESSON_STATE_KEYS or not isinstance(value, str)
            or len(value) > 60_000 for key, value in lessons.items()):
        raise ValueError("Invalid lesson state.")
    vessels = model["vessels"]
    equipment = model["equipment"]
    if model["version"] != 2 or not isinstance(vessels, list) or not 1 <= len(vessels) <= 8:
        raise ValueError("Invalid workbench state.")
    if not isinstance(equipment, list) or len(equipment) > 64 or any(
        not isinstance(item, str) or not 0 < len(item) <= 100 for item in equipment
    ):
        raise ValueError("Invalid equipment state.")
    ids = set()
    for vessel in vessels:
        if not isinstance(vessel, dict) or set(vessel) != {
            "id", "kind", "contents", "volume", "temperature", "ph", "attachments"
        }:
            raise ValueError("Invalid vessel state.")
        vessel_id = vessel["id"]
        if not isinstance(vessel_id, str) or not 0 < len(vessel_id) <= 40 or vessel_id in ids:
            raise ValueError("Invalid vessel ID.")
        ids.add(vessel_id)
        if not isinstance(vessel["kind"], str) or not 0 < len(vessel["kind"]) <= 100:
            raise ValueError("Invalid vessel type.")
        attachments = vessel["attachments"]
        if not isinstance(attachments, list) or len(attachments) > 32 or any(
            not isinstance(item, str) or not 0 < len(item) <= 100 for item in attachments
        ):
            raise ValueError("Invalid attachments.")
        if not (_quantity(vessel["volume"], "mL", 100_000)
                and _quantity(vessel["temperature"], "°C", 5_000)
                and _quantity(vessel["ph"], "pH", 14)):
            raise ValueError("Invalid measurement.")
        contents = vessel["contents"]
        if not isinstance(contents, list) or len(contents) > 46:
            raise ValueError("Invalid vessel contents.")
        seen_chemicals = set()
        for content in contents:
            if not isinstance(content, dict) or set(content) != {"chemicalId", "formula", "phase", "moles"}:
                raise ValueError("Invalid chemical state.")
            chemical_id = content["chemicalId"]
            if not isinstance(chemical_id, str) or chemical_id not in chemical_ids or chemical_id in seen_chemicals:
                raise ValueError("Invalid chemical selection.")
            seen_chemicals.add(chemical_id)
            if content["formula"] is not None and (not isinstance(content["formula"], str) or len(content["formula"]) > 100):
                raise ValueError("Invalid formula.")
            if content["phase"] is not None and (not isinstance(content["phase"], str) or len(content["phase"]) > 40):
                raise ValueError("Invalid phase.")
            record = chemical_ids[chemical_id]
            if content["formula"] not in (None, record.get("formula")) or content["phase"] not in (None, record.get("physical_state")):
                raise ValueError("Chemical facts do not match the catalog.")
            if not _quantity(content["moles"], "mol", 1_000_000):
                raise ValueError("Invalid amount.")
    if not isinstance(model["selectedVesselId"], str) or model["selectedVesselId"] not in ids:
        raise ValueError("Invalid selected vessel.")
