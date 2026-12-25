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
    "burette": {"label": "50 mL burette", "capacity_ml": Decimal("50"), "role": "dispenser"},
    "graduated_cylinder": {"label": "100 mL graduated cylinder", "capacity_ml": Decimal("100"), "role": "measurer"},
    "reagent_bottle": {"label": "Reagent bottle", "capacity_ml": Decimal("100"), "role": "storage"},
    "volumetric_flask": {"label": "100 mL volumetric flask", "capacity_ml": Decimal("100"), "fixed_volume_ml": Decimal("100"), "role": "measurer"},
    "separatory_funnel": {"label": "Separatory funnel", "capacity_ml": Decimal("100"), "role": "separator"},
    "distillation_flask": {"label": "Round-bottom distillation flask", "capacity_ml": Decimal("100"), "role": "reaction_vessel"},
    "round_bottom_flask": {"label": "Round-bottom flask", "capacity_ml": Decimal("100"), "role": "reaction_vessel"},
    "florence_flask": {"label": "Florence flask", "capacity_ml": Decimal("100"), "role": "reaction_vessel"},
    "dropping_funnel": {"label": "Dropping funnel", "capacity_ml": Decimal("50"), "role": "dispenser"},
    "sample_vial": {"label": "Sample vial", "capacity_ml": Decimal("25"), "role": "storage"},
}


class UnsupportedExperiment(ValueError):
    """The requested setup is outside the documented learning model."""


def calculate_flask_preparation(actions):
    """Replay a bounded NaCl solution preparation at a 100 mL mark.

    The arithmetic uses NaCl's 58.44 g/mol formula mass and the definition of
    molarity. Dissolution and mixing are idealized educational states.
    """
    if not isinstance(actions, list) or len(actions) > 4:
        raise UnsupportedExperiment("Use the four flask steps in order.")
    stages = ("add_sample", "add_water", "dissolve", "fill_to_mark")
    state = {"sample": None, "water_ml": Decimal("0"), "dissolved": False,
             "homogeneous": False, "volume_ml": None, "molarity": None}
    history = []
    for index, action in enumerate(actions):
        if not isinstance(action, dict) or action.get("type") != stages[index]:
            raise UnsupportedExperiment("Add sample, water, dissolve, then fill to the mark.")
        kind = stages[index]
        if kind == "add_sample":
            if action.get("chemical") != "NaCl":
                raise UnsupportedExperiment("Only solid sodium chloride is supported in this flask exercise.")
            state["sample"] = _bounded_decimal(action.get("mass_g"), "Sample mass (g)", Decimal("0.1"), Decimal("3"))
        elif kind == "add_water":
            state["water_ml"] = _bounded_decimal(action.get("volume_ml"), "Added water (mL)", Decimal("20"), Decimal("90"))
        elif kind == "dissolve":
            state["dissolved"] = True
        else:
            state["homogeneous"] = True
            state["volume_ml"] = Decimal("100")
            state["molarity"] = state["sample"] / Decimal("58.44") / Decimal("0.1")
        history.append({"type": kind, "sample_mass_g": str(state["sample"]) if state["sample"] is not None else None,
                        "water_added_ml": str(state["water_ml"]), "dissolved": state["dissolved"],
                        "homogeneous": state["homogeneous"],
                        "marked_volume_ml": str(state["volume_ml"]) if state["volume_ml"] else None,
                        "molarity_mol_l": str(state["molarity"].quantize(Decimal("0.0001"))) if state["molarity"] else None})
    return {"chemical": "NaCl", "steps": history, "stage": len(history),
            "sample_mass_g": str(state["sample"]) if state["sample"] is not None else None,
            "water_added_ml": str(state["water_ml"]), "dissolved": state["dissolved"],
            "homogeneous": state["homogeneous"],
            "marked_volume_ml": str(state["volume_ml"]) if state["volume_ml"] else None,
            "molarity_mol_l": str(state["molarity"].quantize(Decimal("0.0001"))) if state["molarity"] else None}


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


def calculate_measured_transfers(actions, *, legacy_bottle_cap_open=False):
    """Replay measured pours across prepared sources and three 250 mL beakers.

    The action list is the complete experiment state. Replaying it gives the
    same source balances and reaction result without trusting browser totals.
    """
    if not isinstance(actions, list) or len(actions) > MAX_ACTIONS:
        raise UnsupportedExperiment("Use up to 24 preparation and transfer actions.")

    sources = {}
    beakers = {f"b{number}": {"volume_ml": Decimal("0"), "acid_mmol": Decimal("0"), "base_mmol": Decimal("0")} for number in range(1, 4)}
    steps = []
    history = []
    stirred = False
    bottle_cap_open = legacy_bottle_cap_open
    def snapshot():
        return {vessel_id: {"volume_ml": str(v["volume_ml"]), "acid_mmol": str(v["acid_mmol"]),
                            "base_mmol": str(v["base_mmol"]), "theoretical_nacl_g": str(min(v["acid_mmol"], v["base_mmol"]) * SODIUM_CHLORIDE_MOLAR_MASS / 1000)}
                for vessel_id, v in beakers.items()}

    def source_snapshot():
        return {source_id: str(source["remaining_ml"]) for source_id, source in sources.items()}

    def summary(vessel):
        acid, base, volume = vessel["acid_mmol"], vessel["base_mmol"], vessel["volume_ml"]
        neutralized = min(acid, base)
        excess = "none" if acid == base else "HCl" if acid > base else "NaOH"
        limiting = "none yet" if neutralized == 0 else "HCl" if acid < base else "NaOH" if base < acid else "equal amounts"
        return {"total_volume_ml": str(volume), "acid_mmol": str(acid), "base_mmol": str(base),
                "neutralized_mmol": str(neutralized), "excess_reagent": excess,
                "excess_mmol": str(abs(acid - base)), "limiting_reagent": limiting,
                "theoretical_nacl_g": str(neutralized * SODIUM_CHLORIDE_MOLAR_MASS / 1000)}
    for action in actions:
        if not isinstance(action, dict):
            raise UnsupportedExperiment("Each experiment action must be an object.")
        kind = action.get("type")
        if kind == "set_bottle_cap":
            if type(action.get("open")) is not bool:
                raise UnsupportedExperiment("Choose whether the Reagent Bottle cap is open or closed.")
            bottle_cap_open = action["open"]
            history.append({"type": kind, "open": bottle_cap_open, "beakers": snapshot(),
                            "sources_remaining_ml": source_snapshot()})
        elif kind == "prepare":
            if action.get("chemical") not in ("HCl", "NaOH"):
                raise UnsupportedExperiment("Only HCl(aq) and NaOH(aq) are supported.")
            if len(sources) >= 12:
                raise UnsupportedExperiment("Use up to 12 prepared solutions.")
            molarity = _bounded_decimal(action.get("molarity"), "Concentration (mol/L)", Decimal("0.01"), Decimal("1.00"))
            vessel = action.get("vessel", "reagent_bottle")
            if not isinstance(vessel, str) or vessel not in GLASSWARE:
                raise UnsupportedExperiment("Select supported source glassware.")
            glassware = GLASSWARE[vessel]
            if vessel == "reagent_bottle" and not bottle_cap_open:
                raise UnsupportedExperiment("Open the Reagent Bottle cap before filling it.")
            volume = _bounded_decimal(action.get("volume_ml"), "Source volume (mL)", Decimal("1"), glassware["capacity_ml"])
            if glassware.get("fixed_volume_ml") and volume != glassware["fixed_volume_ml"]:
                raise UnsupportedExperiment("The volumetric flask supports only its 100 mL mark.")
            source_id = f"s{len(sources) + 1}"
            sources[source_id] = {"chemical": action["chemical"], "molarity": molarity, "vessel": vessel, "initial_ml": volume, "remaining_ml": volume}
            history.append({"type": "prepare", "source_id": source_id, "vessel": vessel,
                            "chemical": action["chemical"], "volume_ml": str(volume),
                            "beakers": snapshot(), "sources_remaining_ml": source_snapshot()})
        elif kind in ("transfer", "drip"):
            source_id = action.get("source_id")
            destination_id = action.get("destination_id", "b1")
            if not isinstance(source_id, str) or source_id not in sources and source_id not in beakers:
                raise UnsupportedExperiment("Select a prepared solution or filled beaker.")
            if not isinstance(destination_id, str) or destination_id not in beakers or destination_id == source_id:
                raise UnsupportedExperiment("Select a different receiving beaker.")
            source = sources.get(source_id) or beakers[source_id]
            if source_id in sources and source["vessel"] == "reagent_bottle" and not bottle_cap_open:
                raise UnsupportedExperiment("Open the Reagent Bottle cap before pouring from it.")
            is_burette = source_id in sources and source["vessel"] == "burette"
            volume = _bounded_decimal(action.get("volume_ml"), "Transfer volume (mL)",
                                      Decimal("0.05") if kind == "drip" else Decimal("0.1") if is_burette else Decimal("1"), Decimal("100"))
            if kind == "drip":
                if source_id not in sources or source["vessel"] != "dropping_funnel":
                    raise UnsupportedExperiment("Only a prepared dropping funnel can deliver drops.")
                if volume > 5 or volume / Decimal("0.05") != (volume / Decimal("0.05")).to_integral_value():
                    raise UnsupportedExperiment("The dropping funnel delivers 0.05 mL drops, up to 5 mL per opening.")
            if is_burette and (volume > 5 or volume * 10 != (volume * 10).to_integral_value()):
                raise UnsupportedExperiment("The burette delivers 0.1 to 5.0 mL in 0.1 mL steps.")
            if kind == "transfer" and source_id in sources and source["vessel"] == "dropping_funnel" and volume > 5:
                raise UnsupportedExperiment("The dropping funnel supports portions of 1 to 5 mL.")
            available = source["remaining_ml"] if source_id in sources else source["volume_ml"]
            if volume > available:
                raise UnsupportedExperiment("Transfer exceeds the solution left in the source.")
            destination = beakers[destination_id]
            if destination["volume_ml"] + volume > 250:
                raise UnsupportedExperiment("The 250 mL beaker capacity is exceeded.")
            if source_id in sources:
                acid = source["molarity"] * volume if source["chemical"] == "HCl" else Decimal("0")
                base = source["molarity"] * volume if source["chemical"] == "NaOH" else Decimal("0")
                source["remaining_ml"] -= volume
            else:
                fraction = volume / available
                acid, base = source["acid_mmol"] * fraction, source["base_mmol"] * fraction
                source["acid_mmol"] -= acid
                source["base_mmol"] -= base
                source["volume_ml"] -= volume
            destination["acid_mmol"] += acid
            destination["base_mmol"] += base
            destination["volume_ml"] += volume
            stirred = False
            history.append({"type": kind, "source_id": source_id, "destination_id": destination_id,
                            "volume_ml": str(volume), "beakers": snapshot(),
                            "sources_remaining_ml": source_snapshot()})
            if destination_id == "b1" or source_id == "b1":
                step = summary(beakers["b1"])
                step.update({"step": len(steps) + 1, "source_id": source_id, "destination_id": destination_id,
                             "volume_ml": str(volume), "added_mmol": str(acid + base),
                             "chemical": source["chemical"] if source_id in sources else "mixture"})
                steps.append(step)
        elif kind == "stir":
            if not any(v["volume_ml"] for v in beakers.values()):
                raise UnsupportedExperiment("Transfer a solution before using the stirring rod.")
            stirred = True
            history.append({"type": "stir", "beakers": snapshot(),
                            "sources_remaining_ml": source_snapshot()})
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

    result = {"equation": REACTION_EQUATION, "steps": steps,
              "result": summary(beakers["b1"]) if beakers["b1"]["volume_ml"] else None,
              "supported_outputs": ["reactant amount", "limiting reagent", "theoretical NaCl"],
              "unsupported_outputs": ["pH", "temperature", "reaction speed", "particle motion", "observed yield"]}
    result["model_version"] = 2
    result["actions"] = history
    result["beakers"] = snapshot()
    result["apparatus"] = {"stirred_since_last_transfer": stirred}
    result["bottle_cap_open"] = bottle_cap_open
    result["sources"] = [
        {"source_id": source_id, "chemical": source["chemical"],
         "molarity": str(source["molarity"]), "vessel": source["vessel"],
         "vessel_label": GLASSWARE[source["vessel"]]["label"],
         "role": GLASSWARE[source["vessel"]]["role"],
         "capacity_ml": str(GLASSWARE[source["vessel"]]["capacity_ml"]),
         "initial_ml": str(source["initial_ml"]),
         "remaining_ml": str(source["remaining_ml"])}
        for source_id, source in sources.items()
    ]
    return result
