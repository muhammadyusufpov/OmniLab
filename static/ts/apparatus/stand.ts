import type { LabState, StandSample } from '../configuration/config.js';
import { canConnect, selectedApparatus } from './compatibility.js';

export type StandSlot = 'base' | 'clamp';

export function standSlotFor(state: LabState, type: string | null): StandSlot | null {
    if (!state.standActive || !type) return null;
    if (state.standClampType === type) return 'clamp';
    if (state.standBaseType === type) return 'base';
    return null;
}

export function currentStandSample(state: LabState): StandSample {
    return {
        chemicals: [...state.selectedChemicals],
        volume: state.currentLiquidVol,
        targetVolume: state.targetLiquidVol,
        color: state.liquidColor,
        precipitateColor: state.precipitateColor
    };
}

// A change of active apparatus must not move the sample into the new vessel.
export function standSelectionPatch(state: LabState, nextType: string): Partial<LabState> {
    if (!state.standActive || selectedApparatus(state) === nextType) return {};
    const previousSlot = standSlotFor(state, selectedApparatus(state));
    const nextSlot = standSlotFor(state, nextType);
    const patch: Partial<LabState> = {};
    if (previousSlot === 'base') patch.standBaseSample = currentStandSample(state);
    if (previousSlot === 'clamp') patch.standClampSample = currentStandSample(state);
    const nextSample = nextSlot === 'base' ? state.standBaseSample
        : nextSlot === 'clamp' ? state.standClampSample : null;
    patch.selectedChemicals = [...(nextSample?.chemicals || [])];
    patch.currentLiquidVol = nextSample?.volume || 0;
    patch.targetLiquidVol = nextSample?.targetVolume || 0;
    patch.liquidColor = nextSample?.color || '#3399ff';
    patch.precipitateColor = nextSample?.precipitateColor || null;
    patch.measuredVolumeMl = null;
    patch.standValveOpen = false;
    return patch;
}

export function attachToStand(state: LabState, type: string): {patch: Partial<LabState>; message: string} {
    const oldSlot = standSlotFor(state, type);
    if (oldSlot) {
        return {
            patch: oldSlot === 'base'
                ? {standBaseType: null, standBaseSample: null}
                : {standClampType: null, standClampSample: null, standValveOpen: false},
            message: `${type} detached. Drag it independently.`
        };
    }
    const base = canConnect('base_slot', type);
    const clamp = canConnect('clamp_slot', type);
    if (!base && !clamp) return {patch: {}, message: `${type} cannot attach to this stand.`};
    const slot: StandSlot = base && !state.standBaseType ? 'base'
        : clamp && !state.standClampType ? 'clamp'
            : base && !clamp ? 'base' : clamp && !base ? 'clamp' : 'base';
    const sample = currentStandSample(state);
    return slot === 'base'
        ? {patch: {standActive: true, standBaseType: type, standBaseSample: sample}, message: `${type} placed on the stand base.`}
        : {patch: {standActive: true, standClampType: type, standClampSample: sample}, message: `${type} secured at the adjustable bosshead.`};
}

export function clampCenterY(baseY: number, state: LabState): number {
    return baseY - state.standHeight;
}

export function standCanDrain(state: LabState): boolean {
    return state.standActive && !!state.standBaseType && !!state.standClampType
        && state.standHeight >= 198 && state.standHeight <= 215
        && ['Filter funnel', 'Separatory Funnel', 'Dropping Funnel', 'Burette'].includes(state.standClampType)
        && ['Laboratory Beaker', 'Erlenmeyer Flask'].includes(state.standBaseType);
}

export function standTransferStep(state: LabState, elapsed: number): Partial<LabState> {
    if (!state.standValveOpen || !standCanDrain(state)) return {};
    const activeSlot = standSlotFor(state, selectedApparatus(state));
    const upper = activeSlot === 'clamp' ? currentStandSample(state) : state.standClampSample;
    const lower = activeSlot === 'base' ? currentStandSample(state) : state.standBaseSample;
    const room = Math.max(0, 160 - (lower?.volume || 0));
    const amount = upper ? Math.min(upper.volume, room, Math.max(0, elapsed) * 38) : 0;
    if (!upper || amount <= 0) return {standValveOpen: false};
    const nextUpper = {...upper, volume: upper.volume - amount,
        targetVolume: Math.max(0, upper.targetVolume - amount)};
    const nextLower = {
        chemicals: [...new Set([...(lower?.chemicals || []), ...upper.chemicals])],
        volume: (lower?.volume || 0) + amount,
        targetVolume: (lower?.targetVolume || 0) + amount,
        color: lower?.volume ? lower.color : upper.color,
        precipitateColor: lower?.precipitateColor || null
    };
    return {
        standClampSample: nextUpper, standBaseSample: nextLower,
        ...(activeSlot === 'clamp' ? {currentLiquidVol: nextUpper.volume, targetLiquidVol: nextUpper.targetVolume} : {}),
        ...(activeSlot === 'base' ? {currentLiquidVol: nextLower.volume, targetLiquidVol: nextLower.targetVolume,
            liquidColor: nextLower.color, selectedChemicals: nextLower.chemicals} : {}),
        standValveOpen: nextUpper.volume > 0 && nextLower.volume < 160
    };
}
