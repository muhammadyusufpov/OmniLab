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
