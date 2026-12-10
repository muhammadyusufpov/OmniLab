"""Bounded teaching model for uncatalyzed peroxide decomposition.

Wilkes University CHM 116 kinetics answer key, p. 60, gives first-order
k=1.93e-3 min^-1 at 40 C and 4.32e-3 min^-1 at 50 C:
https://www.chem.wilkes.edu/~mencer/pdf_docs/Chm116_KINETICS_Key.pdf
Only interpolate between those temperatures. This is an educational model,
not a measured sample or a safe physical procedure.
"""

import math


class UnsupportedKinetics(ValueError):
    pass


def _number(value, name, minimum, maximum):
    if isinstance(value, bool):
        raise UnsupportedKinetics(f"{name} must be a number.")
    try:
        number = float(value)
    except (TypeError, ValueError, OverflowError):
        raise UnsupportedKinetics(f"{name} must be a number.") from None
    if not math.isfinite(number) or not minimum <= number <= maximum:
        raise UnsupportedKinetics(f"{name} must be between {minimum:g} and {maximum:g}.")
    return number


def calculate_peroxide_kinetics(temperature_c, elapsed_min):
    """Use a two-point Arrhenius interpolation and first-order decay."""
    temperature = _number(temperature_c, "Temperature (°C)", 40, 50)
    elapsed = _number(elapsed_min, "Elapsed time (min)", 0, 1200)
    reference_k = 0.00193  # min^-1 at 40 °C
    hot_k = 0.00432  # min^-1 at 50 °C
    gas_constant = 8.314  # J mol^-1 K^-1
    cold_kelvin = 313.15
    hot_kelvin = 323.15
    kelvin = temperature + 273.15
    activation_energy = gas_constant * math.log(hot_k / reference_k) / (1 / cold_kelvin - 1 / hot_kelvin)
    k = reference_k * math.exp((activation_energy / gas_constant) * (1 / cold_kelvin - 1 / kelvin))
    initial_molarity = 0.10

    def sample(minutes):
        remaining = initial_molarity * math.exp(-k * minutes)
        return {"time_min": minutes, "h2o2_mol_l": round(remaining, 6),
                "rate_mol_l_min": round(k * remaining, 8)}

    points = [sample(minute) for minute in range(0, 1201, 60)]
    current = sample(elapsed)
    return {"temperature_c": temperature, "elapsed_min": elapsed,
            "rate_constant_per_min": round(k, 8),
            "activation_energy_kj_mol": round(activation_energy / 1000, 2),
            "half_life_min": round(math.log(2) / k, 1),
            "current": current, "points": points,
            "equation": "2 H₂O₂(aq) → 2 H₂O(l) + O₂(g)",
            "model": "First-order teaching model; fixed initial concentration of 0.10 mol/L. Constant temperature.",
            "boundary": "Educational aid, not a verified simulation or physical procedure. Follow trained supervision."}
