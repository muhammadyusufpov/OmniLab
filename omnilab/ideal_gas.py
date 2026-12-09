"""A bounded, fixed-amount ideal-gas teaching exercise.

OpenStax Chemistry 2e, section 9.2: PV = nRT, R = 0.08206 L atm mol^-1 K^-1.
https://openstax.org/books/chemistry-2e/pages/9-2-relating-pressure-volume-amount-and-temperature-the-ideal-gas-law
The sample is hypothetical. This does not model a particular gas or vessel.
"""

import math


class UnsupportedGasState(ValueError):
    pass


R_L_ATM = 0.08206
AMOUNT_MOL = 0.04


def _bounded_number(value, name, lower, upper):
    if isinstance(value, bool) or not isinstance(value, (int, float, str)):
        raise UnsupportedGasState(f"{name} must be a number.")
    try:
        number = float(value)
    except (ValueError, OverflowError):
        raise UnsupportedGasState(f"{name} must be a number.") from None
    if not math.isfinite(number) or not lower <= number <= upper:
        raise UnsupportedGasState(f"{name} must be between {lower:g} and {upper:g}.")
    return number


def calculate_ideal_gas(volume_l, temperature_c):
    """Return readings and a constant-temperature pressure-volume curve."""
    volume = _bounded_number(volume_l, "Volume (L)", 0.5, 2)
    temperature = _bounded_number(temperature_c, "Temperature (°C)", 0, 50)
    kelvin = temperature + 273.15

    def pressure(at_volume):
        return AMOUNT_MOL * R_L_ATM * kelvin / at_volume

    points = [
        {"volume_l": round(0.5 + step * 0.1, 2),
         "pressure_atm": round(pressure(0.5 + step * 0.1), 5)}
        for step in range(16)
    ]
    current = {"volume_l": round(volume, 3), "pressure_atm": round(pressure(volume), 5)}
    return {
        "temperature_c": temperature,
        "temperature_k": round(kelvin, 2),
        "amount_mol": AMOUNT_MOL,
        "current": current,
        "points": points,
        "model": "PV = nRT; fixed 0.040 mol ideal gas; temperature remains constant along each curve.",
        "boundary": "Educational aid only. Not a verified simulation, real-gas model, pressure-vessel guide, or replacement for supervision.",
    }
