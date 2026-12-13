"""Bounded heating of a 100 g water sample.

OpenStax Chemistry 2e, 5.2 Calorimetry gives q = mcΔT and
c(water) = 4.184 J/(g·°C):
https://openstax.org/books/chemistry-2e/pages/5-2-calorimetry
The electrical input q = P t is assumed to enter water without loss.
"""

from decimal import Decimal, InvalidOperation


class UnsupportedWaterEnergy(ValueError):
    """The input lies outside this ideal teaching model."""


def _bounded(value, label, minimum, maximum):
    if isinstance(value, bool):
        raise UnsupportedWaterEnergy(f"{label} must be a number.")
    try:
        number = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        raise UnsupportedWaterEnergy(f"{label} must be a number.") from None
    if not number.is_finite() or number < minimum or number > maximum:
        raise UnsupportedWaterEnergy(f"{label} must be between {minimum} and {maximum}.")
    return number


def calculate_water_heating(start_c, power_w, duration_s):
    start = _bounded(start_c, "Starting temperature (°C)", Decimal("0"), Decimal("80"))
    power = _bounded(power_w, "Power (W)", Decimal("1"), Decimal("100"))
    duration = _bounded(duration_s, "Time (s)", Decimal("1"), Decimal("120"))
    mass_g = Decimal("100")
    specific_heat = Decimal("4.184")
    energy_j = power * duration
    finish = start + energy_j / (mass_g * specific_heat)
    if finish > 80:
        raise UnsupportedWaterEnergy("This water lesson stops at 80 °C. Lower power or time.")
    points = []
    for step in range(6):
        elapsed = duration * step / 5
        temperature = start + power * elapsed / (mass_g * specific_heat)
        points.append({"time_s": float(elapsed), "temperature_c": float(temperature)})
    return {
        "start_c": float(start), "temperature_c": float(finish),
        "energy_j": float(energy_j), "mass_g": 100,
        "power_w": float(power), "duration_s": float(duration),
        "points": points,
        "model": "Ideal 100 g liquid water; all input energy enters water; no losses or phase change.",
        "source": "https://openstax.org/books/chemistry-2e/pages/5-2-calorimetry",
    }
