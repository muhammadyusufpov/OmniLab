"""Bounded, ideal stoichiometry for the first measured learning exercise.

This is not a kinetic, pH, heat, or particle simulation. The supported
reaction and mole arithmetic follow OpenStax Chemistry 2e, sections 3.3 and
4.5: https://openstax.org/books/chemistry-2e/pages/3-3-molarity and
https://openstax.org/books/chemistry-2e/pages/4-5-quantitative-chemical-analysis.
"""

from decimal import Decimal, InvalidOperation


REACTION_EQUATION = "HCl(aq) + NaOH(aq) → NaCl(aq) + H₂O(l)"
SODIUM_CHLORIDE_MOLAR_MASS = Decimal("58.44")
MAX_ADDITIONS = 12
MAX_ACTIONS = 24
GLASSWARE = {
    "reagent_bottle": {"label": "Reagent bottle", "capacity_ml": Decimal("100")},
    "volumetric_flask": {"label": "100 mL volumetric flask", "capacity_ml": Decimal("100"), "fixed_volume_ml": Decimal("100")},
    "separatory_funnel": {"label": "Separatory funnel", "capacity_ml": Decimal("100")},
    "distillation_flask": {"label": "Round-bottom distillation flask", "capacity_ml": Decimal("100")},
}


class UnsupportedExperiment(ValueError):
    """The requested setup is outside the documented learning model."""


def _bounded_decimal(value, label, minimum, maximum):
    if isinstance(value, bool):
        raise UnsupportedExperiment(f"{label} must be a number.")
    try:
        number = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError):
        raise UnsupportedExperiment(f"{label} must be a number.") from None
    if not number.is_finite() or number < minimum or number > maximum:
        raise UnsupportedExperiment(
            f"{label} must be between {minimum} and {maximum}."
        )
    return number


def calculate_neutralization(additions):
    """Calculate each addition from the actual ordered solution inputs.

    Volumes are assumed additive. Complete reaction is assumed. The returned
    salt mass is a theoretical equivalent, not a measured isolated yield.
    """
    if not isinstance(additions, list) or len(additions) > MAX_ADDITIONS:
        raise UnsupportedExperiment("Use up to 12 solution additions.")

    acid_mmol = Decimal("0")
    base_mmol = Decimal("0")
    total_volume_ml = Decimal("0")
    steps = []
    for index, addition in enumerate(additions, start=1):
        if not isinstance(addition, dict) or addition.get("chemical") not in ("HCl", "NaOH"):
            raise UnsupportedExperiment("Only HCl(aq) and NaOH(aq) are supported.")
        molarity = _bounded_decimal(
            addition.get("molarity"), "Concentration (mol/L)",
            Decimal("0.01"), Decimal("1.00"),
        )
        volume_ml = _bounded_decimal(
            addition.get("volume_ml"), "Volume (mL)",
            Decimal("1"), Decimal("100"),
        )
        total_volume_ml += volume_ml
        if total_volume_ml > 250:
            raise UnsupportedExperiment("The 250 mL beaker capacity is exceeded.")
        amount_mmol = molarity * volume_ml
        if addition["chemical"] == "HCl":
            acid_mmol += amount_mmol
        else:
            base_mmol += amount_mmol

        neutralized_mmol = min(acid_mmol, base_mmol)
        excess_mmol = abs(acid_mmol - base_mmol)
        limiting = (
            "none yet" if neutralized_mmol == 0 else
            "HCl" if acid_mmol < base_mmol else
            "NaOH" if base_mmol < acid_mmol else "equal amounts"
        )
        excess = (
            "none" if excess_mmol == 0 else
            "HCl" if acid_mmol > base_mmol else "NaOH"
        )
        steps.append({
            "step": index,
            "chemical": addition["chemical"],
            "molarity": str(molarity),
            "volume_ml": str(volume_ml),
            "added_mmol": str(amount_mmol),
            "total_volume_ml": str(total_volume_ml),
            "acid_mmol": str(acid_mmol),
            "base_mmol": str(base_mmol),
            "neutralized_mmol": str(neutralized_mmol),
            "excess_reagent": excess,
            "excess_mmol": str(excess_mmol),
            "limiting_reagent": limiting,
            "theoretical_nacl_g": str(
                (neutralized_mmol / Decimal("1000")) * SODIUM_CHLORIDE_MOLAR_MASS
            ),
        })

    return {
        "equation": REACTION_EQUATION,
        "steps": steps,
        "result": steps[-1] if steps else None,
        "supported_outputs": ["reactant amount", "limiting reagent", "theoretical NaCl"],
        "unsupported_outputs": ["pH", "temperature", "reaction speed", "particle motion", "observed yield"],
    }


def calculate_measured_transfers(actions):
    """Replay prepared sources and measured pours into one 250 mL beaker.

    The action list is the complete experiment state. Replaying it gives the
    same source balances and reaction result without trusting browser totals.
    """
    if not isinstance(actions, list) or len(actions) > MAX_ACTIONS:
        raise UnsupportedExperiment("Use up to 24 preparation and transfer actions.")

    sources = {}
    additions = []
    history = []
    stirred = False
    for action in actions:
        if not isinstance(action, dict):
            raise UnsupportedExperiment("Each experiment action must be an object.")
        kind = action.get("type")
        if kind == "prepare":
            if action.get("chemical") not in ("HCl", "NaOH"):
                raise UnsupportedExperiment("Only HCl(aq) and NaOH(aq) are supported.")
            if len(sources) >= 12:
                raise UnsupportedExperiment("Use up to 12 prepared solutions.")
            molarity = _bounded_decimal(action.get("molarity"), "Concentration (mol/L)", Decimal("0.01"), Decimal("1.00"))
            vessel = action.get("vessel", "reagent_bottle")
            if not isinstance(vessel, str) or vessel not in GLASSWARE:
                raise UnsupportedExperiment("Select supported source glassware.")
            glassware = GLASSWARE[vessel]
            volume = _bounded_decimal(action.get("volume_ml"), "Source volume (mL)", Decimal("1"), glassware["capacity_ml"])
            if glassware.get("fixed_volume_ml") and volume != glassware["fixed_volume_ml"]:
                raise UnsupportedExperiment("The volumetric flask supports only its 100 mL mark.")
            source_id = f"s{len(sources) + 1}"
            sources[source_id] = {"chemical": action["chemical"], "molarity": molarity, "vessel": vessel, "initial_ml": volume, "remaining_ml": volume}
            history.append({"type": "prepare", "source_id": source_id, "vessel": vessel, "volume_ml": str(volume)})
        elif kind == "transfer":
            source_id = action.get("source_id")
            if not isinstance(source_id, str) or source_id not in sources:
                raise UnsupportedExperiment("Select a prepared solution.")
            volume = _bounded_decimal(action.get("volume_ml"), "Transfer volume (mL)", Decimal("1"), Decimal("100"))
            source = sources[source_id]
            if volume > source["remaining_ml"]:
                raise UnsupportedExperiment("Transfer exceeds the solution left in the source.")
            if len(additions) >= MAX_ADDITIONS:
                raise UnsupportedExperiment("Use up to 12 transfers into the beaker.")
            proposed = additions + [{"chemical": source["chemical"], "molarity": str(source["molarity"]), "volume_ml": str(volume)}]
            result = calculate_neutralization(proposed)
            additions = proposed
            source["remaining_ml"] -= volume
            stirred = False
            history.append({"type": "transfer", "source_id": source_id, "volume_ml": str(volume)})
        elif kind == "stir":
            if not additions:
                raise UnsupportedExperiment("Transfer a solution before using the stirring rod.")
            stirred = True
            history.append({"type": "stir"})
        elif kind == "heat":
            raise UnsupportedExperiment("Burner heating is not modeled for this experiment. The burner cannot change this result.")
        elif kind == "filter":
            raise UnsupportedExperiment("Filtration is not modeled for this solution. No supported solid can be separated.")
        elif kind == "separate":
            raise UnsupportedExperiment("Layer separation is not modeled. These aqueous solutions have no validated separate layers.")
        elif kind == "distill":
            raise UnsupportedExperiment("Distillation is not modeled. No boiling point or vapor composition is calculated.")
        else:
            raise UnsupportedExperiment("Use a supported preparation, transfer, or apparatus action.")

    result = calculate_neutralization(additions)
    result["model_version"] = 1
    result["actions"] = history
    result["apparatus"] = {"stirred_since_last_transfer": stirred}
    result["sources"] = [
        {"source_id": source_id, "chemical": source["chemical"],
         "molarity": str(source["molarity"]), "vessel": source["vessel"],
         "vessel_label": GLASSWARE[source["vessel"]]["label"],
         "capacity_ml": str(GLASSWARE[source["vessel"]]["capacity_ml"]),
         "initial_ml": str(source["initial_ml"]),
         "remaining_ml": str(source["remaining_ml"])}
        for source_id, source in sources.items()
    ]
    return result
