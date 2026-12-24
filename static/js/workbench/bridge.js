import { addChemical, emptyWorkbench, fromLegacy, parseWorkbench, selectVessel, LESSON_STATE_KEYS } from './state.js';
import { isWorkbenchItem } from './items.js';
let model = emptyWorkbench();
let catalog = new Map();
let ready = false;
const lessonKeys = new Set(LESSON_STATE_KEYS);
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
export function selectWorkbenchVessel(id) {
    if (!ready)
        return null;
    const result = selectVessel(model, id);
    if (result.supported)
        model = result.state;
    return result;
}
export function addChemicalToVessel(id, chemicalId) {
    if (!ready)
        return null;
    const result = addChemical(model, id, chemicalId, catalog);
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
    for (const key of LESSON_STATE_KEYS) {
        const value = storage?.getItem(key);
        if (value !== null && value !== undefined && !(key in model.lessons))
            model.lessons[key] = value;
    }
    try {
        const portions = JSON.parse(storage?.getItem('twoVessels') || 'null');
        if (portions?.first && portions?.second) {
            syncVesselContents(Object.keys(portions.first).filter(id => portions.first[id] > 0), Object.keys(portions.second).filter(id => portions.second[id] > 0), Boolean(portions.secondVisible));
        }
    }
    catch { /* A bad legacy portion record leaves the validated model intact. */ }
    window.dispatchEvent?.(new Event('omnilab:workbench-ready'));
}
export function syncLessonState(key, value) {
    if (!ready || !lessonKeys.has(key))
        return;
    const lessons = { ...model.lessons };
    if (value === null)
        delete lessons[key];
    else if (value.length <= 60000)
        lessons[key] = value;
    model = { ...model, lessons };
}
export function selectWorkbenchItem(id) {
    if (!ready || !isWorkbenchItem(id))
        return false;
    const vesselOptions = ['common:opt-flask', 'common:opt-tube', 'common:opt-beaker', 'common:opt-cylinder'];
    const group = vesselOptions.includes(id) ? 'common:vessel' : id.split(':')[0] + ':';
    const exclusive = group !== 'common:';
    const equipment = exclusive ? model.equipment.filter(item => group === 'common:vessel'
        ? !vesselOptions.includes(item) : !item.startsWith(group)) : model.equipment;
    model = { ...model, equipment: equipment.includes(id) ? equipment : [...equipment, id] };
    return true;
}
export function clearWorkbenchEquipment() {
    if (ready)
        model = { ...model, equipment: [] };
}
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('omnilab:lesson-state-changed', event => {
        const detail = event.detail;
        if (detail)
            syncLessonState(detail.key, detail.value);
    });
    document?.addEventListener?.('click', event => {
        const target = event.target;
        const button = target instanceof Element ? target.closest('[data-workbench-item]') : null;
        if (button?.dataset.workbenchItem)
            selectWorkbenchItem(button.dataset.workbenchItem);
    }, true);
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
        ], selectedVesselId: secondVisible && model.selectedVesselId === 'secondary' ? 'secondary' : 'primary' };
}
export function syncLegacy(patch) {
    if (!ready)
        return;
    if (patch.selectedChemicals) {
        const desired = [...new Set(patch.selectedChemicals)].filter(id => catalog.has(id));
        // The legacy Canvas always displays vessel A, even when the picker targets B.
        const vessel = model.vessels.find(item => item.id === 'primary');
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
            model = { ...model, vessels: model.vessels.map(item => item.id === 'primary'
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