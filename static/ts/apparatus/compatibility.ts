import type { LabState } from '../configuration/config.js';

export type ConnectionPoint = 'heat_zone' | 'base_slot' | 'clamp_slot';

// Only the apparatus named for these classroom setups can attach. The heat zone
// means a supported position above a flame, not direct contact with the flame.
export const compatibleWith: Record<ConnectionPoint, readonly string[]> = {
    heat_zone: [
        'Erlenmeyer Flask', 'Laboratory Beaker', 'Round Bottom Flask',
        'Florence Flask', 'Distillation Flask', 'Evaporating Dish', 'Crucible'
    ],
    base_slot: ['Laboratory Beaker', 'Erlenmeyer Flask', 'Bunsen Burner'],
    clamp_slot: [
        'Round Bottom Flask', 'Florence Flask', 'Distillation Flask',
        'Erlenmeyer Flask', 'Graduated Test Tube', 'Separatory Funnel',
        'Dropping Funnel', 'Condenser', 'Filter funnel', 'Burette'
    ]
};

export const snapPoints = {
    'Bunsen Burner': ['heat_zone'],
    'Clamp stand': ['base_slot', 'clamp_slot']
} as const;

export function selectedApparatus(state: LabState): string | null {
    if (!state.apparatusSelected) return null;
    if (state.glasswareType) return state.glasswareType;
    return ({flask: 'Erlenmeyer Flask', beaker: 'Laboratory Beaker',
        tube: 'Graduated Test Tube', cylinder: 'Graduated Cylinder'} as const)[state.currentVessel];
}

export function canConnect(point: ConnectionPoint, apparatus: string | null): boolean {
    return !!apparatus && compatibleWith[point].includes(apparatus);
}

export function connectionReason(point: ConnectionPoint, apparatus: string | null): string {
    if (!apparatus) return 'Choose an apparatus first, then attach compatible equipment.';
    if (point === 'base_slot')
        return `${apparatus} cannot rest on this stand base. Choose a beaker, Erlenmeyer flask, or burner.`;
    if (point === 'heat_zone') {
        if (['Volumetric Flask', 'Graduated Cylinder'].includes(apparatus))
            return `${apparatus} is calibrated. Heating can change its volume accuracy or crack the glass.`;
        if (['Reagent Bottle', 'Sample Vial', 'Gas Collection Jar', 'Desiccator'].includes(apparatus))
            return `${apparatus} is for storage or collection. An open flame may break it or build pressure.`;
        if (['Petri Dish', 'Watch glass'].includes(apparatus))
            return `${apparatus} is for covering or observing a sample, not heating over a burner.`;
        if (apparatus === 'Mortar and Pestle')
            return 'Mortar and Pestle grinds samples on the bench; it is not heated over a burner.';
        return `${apparatus} has no supported burner setup. Use a heat-safe vessel on a proper support.`;
    }
    if (['Laboratory Beaker', 'Graduated Cylinder'].includes(apparatus))
        return `${apparatus} rests on a bench or support; this clamp does not grip it.`;
    if (['Evaporating Dish', 'Crucible', 'Petri Dish', 'Watch glass'].includes(apparatus))
        return `${apparatus} rests on a support; it does not attach to this clamp slot.`;
    if (['Reagent Bottle', 'Sample Vial', 'Desiccator', 'Gas Collection Jar'].includes(apparatus))
        return `${apparatus} is a storage or collection vessel, not a clamped setup.`;
    return `${apparatus} is used on the bench or by hand; it does not attach to this clamp slot.`;
}
