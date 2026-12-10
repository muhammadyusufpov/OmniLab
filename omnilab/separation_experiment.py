"""Ideal sand and water filtration lesson.

Sand is retained by filter paper while water passes through. This physical
separation follows https://chem.libretexts.org/Courses/Los_Angeles_Southwest_College/LASC__Chemistry_51_-_Fundamentals_of_Chemistry/01%3A_The_Chemical_World/1.01%3A_Sand_and_Water
The model assumes complete transfer and capture. It does not estimate real yield.
"""

from decimal import Decimal, InvalidOperation


class UnsupportedSeparation(ValueError):
    """Action or input outside the supported classroom model."""


def _amount(value, label, upper):
    if isinstance(value, bool):
        raise UnsupportedSeparation(f"{label} must be a number.")
    try:
        result = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        raise UnsupportedSeparation(f"{label} must be a number.") from None
    if not result.is_finite() or result <= 0 or result > upper:
        raise UnsupportedSeparation(f"{label} must be above 0 and at most {upper}.")
    return result


def calculate_filtration(actions):
    """Replay a single prepared mixture through a filter funnel.

    Units remain separate: water is tracked in mL and sand in g. No density
    or real-world recovery is inferred from those quantities.
    """
    if not isinstance(actions, list) or len(actions) > 3:
        raise UnsupportedSeparation("Use one setup, one filter placement, and one pour.")
    water = sand = filtrate = residue = Decimal(0)
    prepared = paper = filtered = False
    history = []
    for action in actions:
        if not isinstance(action, dict):
            raise UnsupportedSeparation("Each action must be an object.")
        kind = action.get("type")
        if kind == "prepare" and not prepared:
            if set(action) != {"type", "water_ml", "sand_g"}:
                raise UnsupportedSeparation("Prepare only water and dry sand.")
            water = _amount(action["water_ml"], "Water volume (mL)", Decimal(100))
            sand = _amount(action["sand_g"], "Dry sand mass (g)", Decimal(20))
            prepared = True
            history.append("Measure sand and water into the source beaker.")
        elif kind == "place_filter" and prepared and not paper and not filtered:
            paper = True
            history.append("Place filter paper in the funnel above the receiving beaker.")
        elif kind == "pour" and paper and not filtered:
            filtrate, residue = water, sand
            water = sand = Decimal(0)
            filtered = True
            history.append("Pour the mixture. Water enters the beaker; sand stays on the paper.")
        elif kind in ("distill", "evaporate", "condense", "separate_layers"):
            raise UnsupportedSeparation("This lesson does not model heating, vapor, cooling, or liquid layers.")
        else:
            raise UnsupportedSeparation("Complete setup, place filter paper, then pour once.")
    return {
        "stage": "filtered" if filtered else "ready_to_pour" if paper else "prepared" if prepared else "empty",
        "source": {"water_ml": str(water), "sand_g": str(sand)},
        "filtrate_water_ml": str(filtrate),
        "retained_sand_g": str(residue),
        "initial_water_ml": str(water + filtrate),
        "initial_sand_g": str(sand + residue),
        "history": history,
        "assumptions": "Ideal complete transfer and capture. Actual recovery and filter losses are not calculated.",
    }
