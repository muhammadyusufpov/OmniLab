// Draw order is part of the scene contract. Effects sit above contents while
// the front glass and instrument overlays stay legible.
export const SCENE_LAYERS = ['rear', 'contents', 'effects', 'front', 'overlays'];
export function sceneFromWorkbench(model, visual) {
    const vessel = model?.vessels.find(item => item.id === model.selectedVesselId);
    return {
        vesselKind: vessel?.kind || visual.currentVessel,
        chemicalIds: vessel ? vessel.contents.map(item => item.chemicalId) : [...visual.selectedChemicals],
        visualFill: visual.currentLiquidVol,
        liquidColor: visual.liquidColor,
        layers: SCENE_LAYERS
    };
}
//# sourceMappingURL=scene.js.map