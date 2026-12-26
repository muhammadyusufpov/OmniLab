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
      title: 'Oxidize copper in air', action: 'Heat, then cool',
      material: 'A dry copper sample in an open crucible, heated in air. The selected temperature and time are classroom conditions.',
      safety: 'A heated crucible can burn skin. Let it cool before handling the solid.',
      source: 'https://openstax.org/books/chemistry-2e/pages/17-6-corrosion',
      fields: [
        {name: 'temperature', label: 'Crucible temperature (°C)', min: 20, max: 700, step: 10, value: 500},
        {name: 'seconds', label: 'Heating time (s)', min: 1, max: 600, step: 1, value: 120},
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
  // Fixed effective heat-transfer rate, matching the bounded water-heating exercise.
  const PHASE_POWER_W = 200;
  const PHASE_VISUAL_SPEED = 10;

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
        changedG: changed, remainingG: remaining, collectedG: collected, phase: 'liquid',
        modelSeconds: energy / PHASE_POWER_W, visualMs: energy / PHASE_POWER_W / PHASE_VISUAL_SPEED * 1000,
        chart: Array.from({length: 6}, (_, index) => {
          const heatJ = energy * index / 5;
          return {heatJ, changedG: heatJ / 2256};
        }),
        result: `${fixed(changed, 3)} g condensed; ${fixed(collected, 3)} g liquid in receiver; ${fixed(remaining, 3)} g vapor remains.`,
        detail: `Vapor came from this lab's heated pure water. At 100 °C and 1 atm, removing ${fixed(energy)} J condenses ${fixed(changed, 3)} g over ${fixed(energy / PHASE_POWER_W, 2)} model seconds at an assumed 200 W cooling rate. The view runs 10 times faster. Ideal collection; other heat loss is not modeled.`,
      };
    }
    if (tool === 'Evaporating Dish') {
      // Water's latent heat at 100 °C is 2256 J/g (OpenStax, College Physics 2e 14.3).
      const mass = Number(input.mass);
      const energy = Number(input.energy);
      const heatFactor = Number(context.heatFactor ?? 1);
      if (!Number.isFinite(heatFactor) || heatFactor <= 0) return {error: 'Turn on the burner before heating water.'};
      const effectivePowerW = PHASE_POWER_W * heatFactor;
      const phaseEnergy = mass * 2256;
      if (energy > phaseEnergy) {
        return {error: `This model stops after ${fixed(phaseEnergy, 1)} J changes the full sample. Reduce heat.`};
      }
      const changed = energy / 2256;
      const remaining = mass - changed;
      return {
        tool, fraction: changed / mass,
        changedG: changed, remainingG: remaining, phase: 'vapor',
        modelSeconds: energy / effectivePowerW, visualMs: energy / effectivePowerW / PHASE_VISUAL_SPEED * 1000,
        chart: Array.from({length: 6}, (_, index) => {
          const heatJ = energy * index / 5;
          return {heatJ, changedG: heatJ / 2256};
        }),
        result: `${fixed(changed, 3)} g evaporated; ${fixed(remaining, 3)} g liquid remains.`,
        detail: `At 100 °C and 1 atm, Q = m × 2256 J/g. ${fixed(energy)} J changes phase over ${fixed(energy / effectivePowerW, 2)} model seconds. The burner setting scales the assumed 200 W effective heating rate; this scale is illustrative, not a measured flame output. The view runs 10 times faster. Temperature stays at 100 °C during this step.`,
      };
    }
    if (tool === 'Crucible') {
      // OpenStax Chemistry 2e 17.6: air oxidizes copper to red Cu2O, then black CuO.
      // This is a bounded qualitative surface observation, not a conversion-rate model.
      const temperature = Number(input.temperature);
      const seconds = Number(input.seconds);
      if (temperature < 500 || seconds < 120) {
        return {error: 'This exercise needs high heat (at least 500 °C) for at least 120 s in air. No oxide result is shown yet.'};
      }
      return {
        tool, fraction: 1, phase: 'solid',
        result: `After ${seconds} s at ${temperature} °C in air, cool the crucible. Copper remains with a black copper(II) oxide surface residue.`,
        detail: 'Copper reacts with oxygen at its surface: 2Cu(s) + O2(g) → 2CuO(s). The black oxide remains after cooling. The extent of oxidation and final mass are not calculated.',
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
