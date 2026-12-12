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

# Sourced static bond diagrams for three discrete molecules in the lab catalog.
# Coordinates are illustrative. These are not reaction or motion models.
MOLECULAR_ATOM_MODELS = {
    "H2O": {
        "name": "Water", "formula": "H₂O",
        "atoms": [
            {"symbol": "H", "element": "Hydrogen", "count": 2},
            {"symbol": "O", "element": "Oxygen", "count": 1},
        ],
        "description": "One water molecule has two hydrogen atoms and one oxygen atom.",
        "source_url": "https://pubchem.ncbi.nlm.nih.gov/compound/962",
        "bond_source_url": WATER["source_url"],
        "geometry": {"name": "Bent", "angle": "104.5°", "explanation": "Two O–H bonds form a bent shape around oxygen.", "source_url": WATER["source_url"]},
        "structure": {
            "atoms": [
                {"id": "O", "symbol": "O", "x": 120, "y": 48},
                {"id": "H1", "symbol": "H", "x": 50, "y": 102},
                {"id": "H2", "symbol": "H", "x": 190, "y": 102},
            ],
            "bonds": [
                {"from": "O", "to": "H1", "order": "single"},
                {"from": "O", "to": "H2", "order": "single"},
            ],
        },
    },
    "CO2": {
        "name": "Carbon dioxide", "formula": "CO₂",
        "atoms": [
            {"symbol": "C", "element": "Carbon", "count": 1},
            {"symbol": "O", "element": "Oxygen", "count": 2},
        ],
        "description": "One carbon dioxide molecule has one carbon atom and two oxygen atoms.",
        "source_url": "https://pubchem.ncbi.nlm.nih.gov/compound/280",
        "bond_source_url": "https://openstax.org/books/chemistry-2e/pages/7-6-molecular-structure-and-polarity",
        "geometry": {"name": "Linear", "angle": "180°", "explanation": "The two O=C bonds point in opposite directions.", "source_url": WATER["source_url"]},
        "structure": {
            "atoms": [
                {"id": "O1", "symbol": "O", "x": 45, "y": 75},
                {"id": "C", "symbol": "C", "x": 120, "y": 75},
                {"id": "O2", "symbol": "O", "x": 195, "y": 75},
            ],
            "bonds": [
                {"from": "O1", "to": "C", "order": "double"},
                {"from": "C", "to": "O2", "order": "double"},
            ],
        },
    },
    "NH3": {
        "name": "Ammonia", "formula": "NH₃",
        "atoms": [
            {"symbol": "N", "element": "Nitrogen", "count": 1},
            {"symbol": "H", "element": "Hydrogen", "count": 3},
        ],
        "description": "One ammonia molecule has one nitrogen atom and three hydrogen atoms.",
        "source_url": "https://pubchem.ncbi.nlm.nih.gov/compound/222",
        "bond_source_url": "https://openstax.org/books/chemistry-2e/pages/7-3-lewis-symbols-and-structures",
        "geometry": {"name": "Trigonal pyramidal", "angle": "106.8°", "explanation": "Three N–H bonds form a pyramid around nitrogen. One lone pair sits above nitrogen.", "source_url": WATER["source_url"]},
        "structure": {
            "atoms": [
                {"id": "N", "symbol": "N", "x": 120, "y": 63},
                {"id": "H1", "symbol": "H", "x": 45, "y": 105},
                {"id": "H2", "symbol": "H", "x": 195, "y": 105},
                {"id": "H3", "symbol": "H", "x": 120, "y": 140},
            ],
            "bonds": [
                {"from": "N", "to": "H1", "order": "single"},
                {"from": "N", "to": "H2", "order": "single", "perspective": "wedge"},
                {"from": "N", "to": "H3", "order": "single", "perspective": "dash"},
            ],
        },
    },
}
