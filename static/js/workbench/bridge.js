import { addChemical, emptyWorkbench, fromLegacy, parseWorkbench } from './state.js';
let model = emptyWorkbench();
let catalog = new Map();
let ready = false;
export function isWorkbenchReady() { return ready; }
export function getWorkbench() {
    return structuredClone(model);
}
export function readWorkbench() { return ready ? model : null; }
// Reaction analysis describes vessel A, which is also the vessel shown in
// Current setup. A second vessel is analyzed only after its contents move in.
export function getAnalysisChemicalIds() {
    if (!ready)
        return null;
    const primary = model.vessels.find(vessel => vessel.id === 'primary');
    return primary ? primary.contents.map(content => content.chemicalId) : [];
}
// Chemical cards use the same transition as saved work. The legacy view still
// supplies the pouring animation and is kept in sync by updateLabState.
export function addSelectedChemical(chemicalId) {
    if (!ready)
        return null;
    const result = addChemical(model, model.selectedVesselId, chemicalId, catalog);
    if (result.supported)
        model = result.state;
    return result;
}
export function setWorkbenchCatalog(records, chemicals, kind) {
    catalog = new Map(records.map(record => [record.id, record]));
    const initial = window.omnilabInitialWorkbench;
    model = parseWorkbench(initial, catalog) || fromLegacy(chemicals, kind, catalog);
    ready = true;
    const storage = window.omnilabLabStorage;
    try {
        const portions = JSON.parse(storage?.getItem('twoVessels') || 'null');
        if (portions?.first && portions?.second) {
            syncVesselContents(Object.keys(portions.first).filter(id => portions.first[id] > 0), Object.keys(portions.second).filter(id => portions.second[id] > 0), Boolean(portions.secondVisible));
        }
    }
    catch { /* A bad legacy portion record leaves the validated model intact. */ }
    window.dispatchEvent?.(new Event('omnilab:workbench-ready'));
}
export function syncVesselContents(first, second, secondVisible) {
    if (!ready)
        return;
    const primary = model.vessels.find(item => item.id === 'primary') || emptyWorkbench().vessels[0];
    const secondary = model.vessels.find(item => item.id === 'secondary') || { ...emptyWorkbench('beaker').vessels[0], id: 'secondary' };
    const contents = (vessel, ids) => {
        const existing = new Map(vessel.contents.map(item => [item.chemicalId, item]));
        return [...new Set(ids)].filter(id => catalog.has(id)).map(id => existing.get(id) || {
            chemicalId: id, formula: catalog.get(id)?.formula || null,
            phase: catalog.get(id)?.physical_state || null,
            moles: { value: null, unit: 'mol', evidence: 'unknown' }
        });
    };
    const updated = (vessel, ids) => {
        const nextContents = contents(vessel, ids);
        const changed = nextContents.length !== vessel.contents.length
            || nextContents.some((item, index) => item.chemicalId !== vessel.contents[index].chemicalId);
        return { ...vessel, contents: nextContents,
            ...(changed ? { volume: { value: null, unit: 'mL', evidence: 'unknown' },
                temperature: { value: null, unit: '°C', evidence: 'unknown' },
                ph: { value: null, unit: 'pH', evidence: 'unknown' } } : {}) };
    };
    model = { ...model, vessels: [
            updated(primary, first),
            ...(secondVisible ? [updated(secondary, second)] : [])
        ], selectedVesselId: 'primary' };
}
export function syncLegacy(patch) {
    if (!ready)
        return;
    if (patch.selectedChemicals) {
        const desired = [...new Set(patch.selectedChemicals)].filter(id => catalog.has(id));
        const vessel = model.vessels.find(item => item.id === model.selectedVesselId);
        if (vessel) {
            const existing = new Map(vessel.contents.map(content => [content.chemicalId, content]));
            for (const id of desired) {
                if (!existing.has(id)) {
                    const result = addChemical(model, vessel.id, id, catalog);
                    model = result.state;
                }
            }
            model = { ...model, vessels: model.vessels.map(item => item.id === vessel.id
                    ? { ...item, contents: item.contents.filter(content => desired.includes(content.chemicalId)),
                        ...(item.contents.some(content => !desired.includes(content.chemicalId))
                            ? { volume: { value: null, unit: 'mL', evidence: 'unknown' },
                                temperature: { value: null, unit: '°C', evidence: 'unknown' },
                                ph: { value: null, unit: 'pH', evidence: 'unknown' } } : {}) }
                    : item) };
        }
    }
    if (patch.currentVessel || patch.glasswareType !== undefined) {
        const kind = patch.glasswareType || patch.currentVessel;
        if (kind)
            model = { ...model, vessels: model.vessels.map(item => item.id === model.selectedVesselId
                    ? { ...item, kind } : item) };
    }
    if (patch.secondVesselVisible === true && !model.vessels.some(item => item.id === 'secondary')) {
        const secondary = emptyWorkbench('beaker').vessels[0];
        model = { ...model, vessels: [...model.vessels, { ...secondary, id: 'secondary' }] };
    }
    if (patch.secondVesselVisible === false) {
        model = { ...model, vessels: model.vessels.filter(item => item.id !== 'secondary'),
            selectedVesselId: 'primary' };
    }
}
//# sourceMappingURL=bridge.js.map