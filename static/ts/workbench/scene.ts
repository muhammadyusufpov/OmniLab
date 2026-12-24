import type {WorkbenchState} from './state.js';

// Read-only facts the renderer may display. Visual fill is deliberately separate
// from measured milliliters, so animation cannot become a laboratory reading.
export interface SceneSnapshot {
    vesselKind: string;
    chemicalIds: readonly string[];
    visualFill: number;
    liquidColor: string;
    layers: typeof SCENE_LAYERS;
}

// Draw order is part of the scene contract. Effects sit above contents while
// the front glass and instrument overlays stay legible.
export const SCENE_LAYERS = ['rear', 'contents', 'effects', 'front', 'overlays'] as const;

export function sceneFromWorkbench(model: Readonly<WorkbenchState> | null, visual: {
    currentVessel: string; selectedChemicals: readonly string[];
    currentLiquidVol: number; liquidColor: string;
}): SceneSnapshot {
    const vessel = model?.vessels.find(item => item.id === model.selectedVesselId);
    return {
        vesselKind: vessel?.kind || visual.currentVessel,
        chemicalIds: vessel ? vessel.contents.map(item => item.chemicalId) : [...visual.selectedChemicals],
        visualFill: visual.currentLiquidVol,
        liquidColor: visual.liquidColor,
        layers: SCENE_LAYERS
    };
}
