"""Source-backed molecular structures, separate from their presentation."""

WATER = {
    "name": "Water",
    "formula": "H₂O",
    "geometry": "Bent",
    "angle_degrees": 104.5,
    "atoms": (
        {"id": "O", "element": "Oxygen", "symbol": "O", "x": 240, "y": 105},
        {"id": "H1", "element": "Hydrogen", "symbol": "H", "x": 134, "y": 187},
        {"id": "H2", "element": "Hydrogen", "symbol": "H", "x": 346, "y": 187},
    ),
    "bonds": (
        {"from": "O", "to": "H1", "order": "single", "x1": 240, "y1": 105, "x2": 134, "y2": 187},
        {"from": "O", "to": "H2", "order": "single", "x1": 240, "y1": 105, "x2": 346, "y2": 187},
    ),
    "source_url": "https://openstax.org/books/chemistry-2e/pages/7-6-molecular-structure-and-polarity",
}
