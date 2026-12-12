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

# Atom counts for a small set of discrete molecules in the lab catalog.
# These are composition views, not bond, geometry, or reaction models.
MOLECULAR_ATOM_MODELS = {
    "H2O": {
        "name": "Water", "formula": "H₂O",
        "atoms": [
            {"symbol": "H", "element": "Hydrogen", "count": 2},
            {"symbol": "O", "element": "Oxygen", "count": 1},
        ],
        "description": "One water molecule has two hydrogen atoms and one oxygen atom.",
        "source_url": "https://pubchem.ncbi.nlm.nih.gov/compound/962",
    },
    "CO2": {
        "name": "Carbon dioxide", "formula": "CO₂",
        "atoms": [
            {"symbol": "C", "element": "Carbon", "count": 1},
            {"symbol": "O", "element": "Oxygen", "count": 2},
        ],
        "description": "One carbon dioxide molecule has one carbon atom and two oxygen atoms.",
        "source_url": "https://pubchem.ncbi.nlm.nih.gov/compound/280",
    },
    "NH3": {
        "name": "Ammonia", "formula": "NH₃",
        "atoms": [
            {"symbol": "N", "element": "Nitrogen", "count": 1},
            {"symbol": "H", "element": "Hydrogen", "count": 3},
        ],
        "description": "One ammonia molecule has one nitrogen atom and three hydrogen atoms.",
        "source_url": "https://pubchem.ncbi.nlm.nih.gov/compound/222",
    },
}
