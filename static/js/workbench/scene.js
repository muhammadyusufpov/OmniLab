export function sceneFromWorkbench(model, visual) {
    const vessel = model?.vessels.find(item => item.id === model.selectedVesselId);
    return {
        vesselKind: vessel?.kind || visual.currentVessel,
        chemicalIds: vessel ? vessel.contents.map(item => item.chemicalId) : [...visual.selectedChemicals],
        visualFill: visual.currentLiquidVol,
        liquidColor: visual.liquidColor
    };
}
//# sourceMappingURL=scene.js.map