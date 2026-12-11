"""Bounded NO2/N2O4 equilibrium exercise at 25 °C.

OpenStax Chemistry 2e, section 13.2 gives Kc = 1.6 × 10² for
2 NO2(g) ⇌ N2O4(g) at 25 °C and a 0.10 M initial NO2 example.
https://openstax.org/books/chemistry-2e/pages/13-2-equilibrium-constants
"""

import math


class UnsupportedEquilibriumState(ValueError):
    pass


KC = 160.0


def _concentrations(initial_no2):
    # Total NO2 units are conserved: C = [NO2] + 2[N2O4].
    no2 = 2 * initial_no2 / (1 + math.sqrt(1 + 8 * KC * initial_no2))
    n2o4 = KC * no2 * no2
    return no2, n2o4


def calculate_equilibrium(initial_no2_m):
    if isinstance(initial_no2_m, bool) or not isinstance(initial_no2_m, (int, float, str)):
        raise UnsupportedEquilibriumState("Initial NO₂ concentration must be a number.")
    try:
        initial = float(initial_no2_m)
    except (ValueError, OverflowError):
        raise UnsupportedEquilibriumState("Initial NO₂ concentration must be a number.") from None
    if not math.isfinite(initial) or not 0.02 <= initial <= 0.2:
        raise UnsupportedEquilibriumState("Initial NO₂ concentration must be 0.02–0.20 mol/L.")
    no2, n2o4 = _concentrations(initial)
    points = []
    for step in range(19):
        start = 0.02 + step * 0.01
        point_no2, point_n2o4 = _concentrations(start)
        points.append({"initial_no2_m": round(start, 3), "no2_m": round(point_no2, 6),
                       "n2o4_m": round(point_n2o4, 6)})
    return {
        "initial_no2_m": round(initial, 4),
        "temperature_c": 25,
        "kc": KC,
        "current": {"no2_m": round(no2, 6), "n2o4_m": round(n2o4, 6)},
        "points": points,
        "model": "2 NO₂(g) ⇌ N₂O₄(g); Kc = [N₂O₄]/[NO₂]² = 160 at 25 °C.",
        "boundary": "Educational aid only. This ideal concentration calculation does not model reaction time, gas color, pressure, temperature changes, or a physical vessel. It is not a verified simulation or a replacement for supervision.",
    }
