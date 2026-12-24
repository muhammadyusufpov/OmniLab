import type { LabState } from '../configuration/config.js';

// Bounded classroom model: 100 g pure water, open vessel, 1 atm, 200 W
// effective heat input. Ten simulated seconds pass per real second.
// OpenStax Chemistry 2e, 5.1 and Appendix E: c = 4.184 J/(g °C),
// normal boiling point 100 °C, enthalpy of vaporization 2257 J/g.
const MASS_G = 100;
const HEAT_CAPACITY = 4.184;
const LATENT_HEAT = 2257;
const POWER_W = 200;
const SIM_SPEED = 10;

export function advanceWaterHeating(state: LabState, elapsedSeconds: number): Partial<LabState> {
    const pureWater = state.selectedChemicals.length === 1
        && state.selectedChemicals[0] === 'H2O'
        && !state.glasswareType
        && (state.currentVessel === 'flask' || state.currentVessel === 'beaker')
        && state.currentLiquidVol > 0;
    if (!pureWater) return {waterTemperatureC: 25, waterVaporizedFraction: 0, waterBoilIntensity: 0};

    let temperature = state.waterTemperatureC;
    let vaporized = state.waterVaporizedFraction;
    if (state.burnerActive && vaporized < 1) {
        let energy = POWER_W * SIM_SPEED * elapsedSeconds;
        const toBoiling = (100 - temperature) * MASS_G * HEAT_CAPACITY * (1 - vaporized);
        if (energy < toBoiling) temperature += energy / (MASS_G * HEAT_CAPACITY * (1 - vaporized));
        else {
            temperature = 100;
            energy -= toBoiling;
            vaporized = Math.min(1, vaporized + energy / (MASS_G * LATENT_HEAT));
        }
    } else {
        // Cooling eases over time. Evaporated water does not reappear.
        temperature = 25 + (temperature - 25) * Math.exp(-elapsedSeconds / 24);
    }
    // Small nucleation bubbles appear before a rolling boil.
    const targetIntensity = state.burnerActive && vaporized < 1
        ? (temperature >= 100 ? 1 : Math.max(0, (temperature - 90) / 10) * 0.25)
        : 0;
    const intensity = state.waterBoilIntensity
        + (targetIntensity - state.waterBoilIntensity) * (1 - Math.exp(-elapsedSeconds / 2));
    return {
        waterTemperatureC: Math.max(25, Math.min(100, temperature)),
        waterVaporizedFraction: vaporized,
        waterBoilIntensity: intensity,
    };
}
