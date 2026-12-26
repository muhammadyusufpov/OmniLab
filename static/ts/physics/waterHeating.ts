import type { LabState } from '../configuration/config.js';

// Bounded classroom model: 100 g water, open vessel, 1 atm, 200 W
// effective heat input. Ten simulated seconds pass per real second.
// OpenStax Chemistry 2e, 5.1 and Appendix E: c = 4.184 J/(g °C),
// normal boiling point 100 °C, enthalpy of vaporization 2257 J/g.
const MASS_G = 100;
const HEAT_CAPACITY = 4.184;
const LATENT_HEAT = 2257;
const POWER_W = 200;
const SIM_SPEED = 10;
const SOLUTION_MOLALITY = 0.2;
const MAX_SOLUTION_EVAPORATION = 0.2;
const HEATABLE_GLASSWARE = new Set(['Erlenmeyer Flask', 'Laboratory Beaker', 'Round Bottom Flask',
    'Florence Flask', 'Distillation Flask', 'Evaporating Dish', 'Crucible']);

// Relative effective heat input for the bounded classroom sample, not measured
// flame temperatures or calibrated burner output. Q = mcΔT governs the sample.
export function burnerHeatFactor(state: LabState): number {
    if (!state.burnerActive || state.burnerAttached === false) return 0;
    const gas = {low: 0.55, medium: 1, high: 1.45}[state.burnerGasLevel] ?? 1;
    const air = {closed: 0.15, half: 1, open: 1.2}[state.burnerAirSetting] ?? 1;
    return gas * air;
}

export interface HeatingSample {
    label: string;
    boilingPointC: number;
    maxEvaporation: number;
    isSolution: boolean;
}

export function getHeatingSample(state: LabState): HeatingSample | null {
    if ((state.glasswareType ? !HEATABLE_GLASSWARE.has(state.glasswareType)
        : state.currentVessel !== 'flask' && state.currentVessel !== 'beaker')
        || state.currentLiquidVol <= 0) return null;
    const chemicals = [...state.selectedChemicals].sort().join('+');
    if (chemicals === 'H2O') return {label: 'Water', boilingPointC: 100, maxEvaporation: 1, isSolution: false};
    // Explicit fixed classroom samples. The picker does not measure a real mixture's concentration.
    // OpenStax Chemistry 2e 11.4: ΔTb = Kb × solute-particle molality; water Kb = 0.512 °C/m.
    // NaCl uses the ideal dilute two-ion limit; sucrose stays molecular.
    if (chemicals === 'H2O+NaCl' || chemicals === 'C12H22O11+H2O') {
        const salt = chemicals === 'H2O+NaCl';
        return {
            label: salt ? 'Salt water' : 'Sugar water',
            boilingPointC: 100 + 0.512 * SOLUTION_MOLALITY * (salt ? 2 : 1),
            maxEvaporation: MAX_SOLUTION_EVAPORATION,
            isSolution: true,
        };
    }
    return null;
}

export function advanceWaterHeating(state: LabState, elapsedSeconds: number): Partial<LabState> {
    const sample = getHeatingSample(state);
    if (!sample) return {
        waterTemperatureC: 25,
        waterVaporizedFraction: state.currentLiquidVol > 0 && state.selectedChemicals.includes('H2O')
            ? state.waterVaporizedFraction : 0,
        waterBoilIntensity: 0,
    };

    let temperature = state.waterTemperatureC;
    let vaporized = state.waterVaporizedFraction;
    // The solute remains while water evaporates, so molality rises.
    const boilingPoint = sample.isSolution
        ? 100 + (sample.boilingPointC - 100) / Math.max(0.8, 1 - vaporized)
        : sample.boilingPointC;
    const heatFactor = burnerHeatFactor(state);
    if (heatFactor > 0 && vaporized < sample.maxEvaporation) {
        let energy = POWER_W * heatFactor * SIM_SPEED * elapsedSeconds;
        const toBoiling = Math.max(0, boilingPoint - temperature) * MASS_G * HEAT_CAPACITY * (1 - vaporized);
        if (energy < toBoiling) temperature += energy / (MASS_G * HEAT_CAPACITY * (1 - vaporized));
        else {
            temperature = boilingPoint;
            energy -= toBoiling;
            vaporized = Math.min(sample.maxEvaporation, vaporized + energy / (MASS_G * LATENT_HEAT));
        }
    } else if (heatFactor === 0) {
        // Cooling eases over time. Evaporated water does not reappear.
        temperature = 25 + (temperature - 25) * Math.exp(-elapsedSeconds / 24);
    }
    // Small nucleation bubbles appear before a rolling boil.
    const targetIntensity = heatFactor > 0 && vaporized < sample.maxEvaporation
        ? (temperature >= boilingPoint ? 1 : Math.max(0, (temperature - 90) / (boilingPoint - 90)) * 0.25)
        : 0;
    const intensity = state.waterBoilIntensity
        + (targetIntensity - state.waterBoilIntensity) * (1 - Math.exp(-elapsedSeconds / 2));
    return {
        waterTemperatureC: Math.max(25, Math.min(boilingPoint, temperature)),
        waterVaporizedFraction: vaporized,
        waterBoilIntensity: intensity,
    };
}

// The bounded heating model starts with 100 g of pure water. Only vapor that
// was made on this bench can enter the condenser.
export function getCondenserSupply(state: LabState): number {
    if (state.glasswareType !== 'Condenser' || state.selectedChemicals.length !== 1
        || state.selectedChemicals[0] !== 'H2O') return 0;
    return Math.max(0, 100 * state.waterVaporizedFraction - state.waterCondensateG);
}
