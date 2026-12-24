// Bounded classroom calculations. Sources are shown beside each exercise.
(() => {
  const lessons = {
    'Evaporating Dish': {
      title: 'Evaporate water', action: 'Apply heat', material: 'Pure water at 100 °C and 1 atm. No heat loss or warming is modeled.',
      safety: 'Hot water and steam can burn skin.',
      source: 'https://openstax.org/books/college-physics-2e/pages/14-3-phase-change-and-latent-heat',
      fields: [
        {name: 'mass', label: 'Water mass (g)', min: 1, max: 5, step: 0.1, value: 2},
        {name: 'energy', label: 'Heat supplied (J)', min: 1, max: 5000, step: 1, value: 2256},
      ],
    },
    'Crucible': {
      title: 'Heat a copper sample', action: 'Apply heat', material: 'Copper at 20 °C',
      safety: 'A heated crucible and copper can burn skin.',
      source: 'https://openstax.org/books/college-physics-2e/pages/14-2-temperature-change-and-heat-capacity',
      fields: [
        {name: 'mass', label: 'Copper mass (g)', min: 1, max: 10, step: 0.1, value: 5},
        {name: 'energy', label: 'Heat supplied (J)', min: 1, max: 100, step: 1, value: 50},
      ],
    },
    'Condenser': {
      title: 'Collect heated water vapor', action: 'Cool vapor', material: 'Only water vapor made by heating pure water in this lab can enter. Condensate collects in the receiver.',
      safety: 'Hot steam and condensate can burn skin.',
      source: 'https://openstax.org/books/college-physics-2e/pages/14-3-phase-change-and-latent-heat',
      fields: [
        {name: 'energy', label: 'Heat removed (J)', min: 1, max: 5000, step: 1, value: 2256},
      ],
    },
    'Gas Collection Jar': {
      title: 'Collect hydrogen over water', action: 'Collect gas', material: 'Zinc and aqueous HCl at 25 °C',
      safety: 'Hydrogen is flammable. Hydrochloric acid is corrosive.',
      source: 'https://openstax.org/books/chemistry-2e/pages/4-2-classifying-chemical-reactions',
      extraSource: 'https://openstax.org/books/chemistry-atoms-first-2e/pages/e-water-properties',
      lawSource: 'https://openstax.org/books/chemistry-2e/pages/9-3-stoichiometry-of-gaseous-substances-mixtures-and-reactions',
      fields: [
        {name: 'zinc', label: 'Zinc mass (g)', min: 0.05, max: 1, step: 0.01, value: 0.2},
        {name: 'acidMl', label: 'HCl volume (mL)', min: 10, max: 50, step: 1, value: 20},
        {name: 'acidM', label: 'HCl concentration (mol/L)', min: 0.1, max: 1, step: 0.1, value: 0.5},
      ],
    },
  };
  const fixed = (number, places = 2) => Number(number.toFixed(places));

  function calculate(tool, input, context = {}) {
    const lesson = lessons[tool];
    if (!lesson) return {error: 'Choose a supported physical tool.'};
    for (const field of lesson.fields) {
      const value = Number(input[field.name]);
      if (!Number.isFinite(value) || value < field.min || value > field.max || input[field.name] === '') {
        return {error: `${field.label} must be from ${field.min} to ${field.max}.`};
      }
    }
    if (tool === 'Condenser') {
      const availableG = Number(context.availableG);
      if (!Number.isFinite(availableG) || availableG <= 0) {
        return {error: 'No heated water vapor is available. Heat pure water in an open flask or beaker first.'};
      }
      const energy = Number(input.energy);
      const changed = energy / 2256;
      if (changed > availableG + 0.000001) {
        return {error: `Only ${fixed(availableG, 3)} g of heated water vapor is available. Remove less heat.`};
      }
      const remaining = Math.max(0, availableG - changed);
      const collected = Number(context.collectedG || 0) + changed;
      return {
        tool, fraction: Math.min(1, collected / (availableG + Number(context.collectedG || 0))),
        changedG: changed, phase: 'liquid',
        chart: Array.from({length: 6}, (_, index) => {
          const heatJ = energy * index / 5;
          return {heatJ, changedG: heatJ / 2256};
        }),
        result: `${fixed(changed, 3)} g condensed; ${fixed(collected, 3)} g liquid in receiver; ${fixed(remaining, 3)} g vapor remains.`,
        detail: `Vapor came from this lab's heated pure water. At 100 °C and 1 atm, removing ${fixed(energy)} J condenses ${fixed(changed, 3)} g. Ideal collection; heat loss is not modeled.`,
      };
    }
    if (tool === 'Evaporating Dish') {
      // Water's latent heat at 100 °C is 2256 J/g (OpenStax, College Physics 2e 14.3).
      const mass = Number(input.mass);
      const energy = Number(input.energy);
      const phaseEnergy = mass * 2256;
      if (energy > phaseEnergy) {
        return {error: `This model stops after ${fixed(phaseEnergy, 1)} J changes the full sample. Reduce heat.`};
      }
      const changed = energy / 2256;
      const remaining = mass - changed;
      return {
        tool, fraction: changed / mass,
        phase: 'vapor',
        chart: Array.from({length: 6}, (_, index) => {
          const heatJ = energy * index / 5;
          return {heatJ, changedG: heatJ / 2256};
        }),
        result: `${fixed(changed, 3)} g evaporated; ${fixed(remaining, 3)} g liquid remains.`,
        detail: `At 100 °C and 1 atm, Q = m × 2256 J/g. ${fixed(energy)} J changes phase. Temperature stays at 100 °C during this step.`,
      };
    }
    if (tool === 'Crucible') {
      // Copper's specific heat is 0.387 J/(g °C) (OpenStax, College Physics 2e 14.2).
      const final = 20 + Number(input.energy) / (Number(input.mass) * 0.387);
      if (final > 200) return {error: 'This copper model stops at 200 °C. Reduce heat or increase mass.'};
      return {
        tool, fraction: (final - 20) / 180,
        result: `Copper reaches ${fixed(final, 1)} °C. Its mass remains ${fixed(Number(input.mass), 2)} g.`,
        detail: 'Ideal heat balance: Q = m × 0.387 J/(g °C) × ΔT. No heat loss, oxidation, or melting is modeled.',
      };
    }
    // Zn + 2HCl → ZnCl₂ + H₂. Collect over water at 25 °C and 1 atm.
    // Water vapor pressure: 23.8 torr. Dry H₂ pressure: (760 - 23.8)/760 atm.
    const zincMol = Number(input.zinc) / 65.38;
    const acidMol = Number(input.acidMl) / 1000 * Number(input.acidM);
    const hydrogenMol = Math.min(zincMol, acidMol / 2);
    const gasMl = hydrogenMol * 0.082057 * 298.15 / ((760 - 23.8) / 760) * 1000;
    if (gasMl > 250) return {error: 'This collection jar holds at most 250 mL. Reduce the reagents.'};
    return {
      tool, fraction: gasMl / 250,
      result: `${fixed(gasMl, 1)} mL H₂ collected over water; ${fixed(hydrogenMol * 1000, 3)} mmol H₂ formed.`,
      detail: `Theoretical maximum from Zn + 2HCl → ZnCl₂ + H₂. At 25 °C and 1 atm, water vapor contributes 23.8 torr. Reaction rate and gas loss are not modeled. Hydrogen is flammable.`,
    };
  }

  const api = {lessons, calculate};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.omnilabPhysicalTools = api;
})();
