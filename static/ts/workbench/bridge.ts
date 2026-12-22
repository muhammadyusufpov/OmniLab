import {addChemical, emptyWorkbench, fromLegacy, parseWorkbench,
    type ChemicalRecord, type Transition, type WorkbenchState} from './state.js';

let model: WorkbenchState = emptyWorkbench();
let catalog = new Map<string, ChemicalRecord>();
let ready = false;

export function isWorkbenchReady(): boolean { return ready; }

export function getWorkbench(): WorkbenchState {
    return structuredClone(model);
}

export function readWorkbench(): Readonly<WorkbenchState> | null { return ready ? model : null; }

// Reaction analysis describes vessel A, which is also the vessel shown in
// Current setup. A second vessel is analyzed only after its contents move in.
export function getAnalysisChemicalIds(): string[] | null {
    if (!ready) return null;
    const primary = model.vessels.find(vessel => vessel.id === 'primary');
    return primary ? primary.contents.map(content => content.chemicalId) : [];
}

// Chemical cards use the same transition as saved work. The legacy view still
// supplies the pouring animation and is kept in sync by updateLabState.
export function addSelectedChemical(chemicalId: string): Transition | null {
    if (!ready) return null;
    const result = addChemical(model, model.selectedVesselId, chemicalId, catalog);
    if (result.supported) model = result.state;
    return result;
}

export function setWorkbenchCatalog(records: ChemicalRecord[], chemicals: string[], kind: string): void {
    catalog = new Map(records.map(record => [record.id, record]));
    const initial = (window as Window & {omnilabInitialWorkbench?: unknown}).omnilabInitialWorkbench;
    model = parseWorkbench(initial, catalog) || fromLegacy(chemicals, kind, catalog);
    ready = true;
    const storage = (window as Window & {omnilabLabStorage?: {getItem: (key: string) => string | null}}).omnilabLabStorage;
    try {
        const portions = JSON.parse(storage?.getItem('twoVessels') || 'null');
        if (portions?.first && portions?.second) {
            syncVesselContents(Object.keys(portions.first).filter(id => portions.first[id] > 0),
                Object.keys(portions.second).filter(id => portions.second[id] > 0),
                Boolean(portions.secondVisible));
        }
    } catch { /* A bad legacy portion record leaves the validated model intact. */ }
    window.dispatchEvent?.(new Event('omnilab:workbench-ready'));
}

export function syncVesselContents(first: string[], second: string[], secondVisible: boolean): void {
    if (!ready) return;
    const primary = model.vessels.find(item => item.id === 'primary') || emptyWorkbench().vessels[0];
    const secondary = model.vessels.find(item => item.id === 'secondary') || {...emptyWorkbench('beaker').vessels[0], id: 'secondary'};
    const contents = (vessel: typeof primary, ids: string[]) => {
        const existing = new Map(vessel.contents.map(item => [item.chemicalId, item]));
        return [...new Set(ids)].filter(id => catalog.has(id)).map(id => existing.get(id) || {
            chemicalId: id, formula: catalog.get(id)?.formula || null,
            phase: catalog.get(id)?.physical_state || null,
            moles: {value: null, unit: 'mol' as const, evidence: 'unknown' as const}
        });
    };
    const updated = (vessel: typeof primary, ids: string[]) => {
        const nextContents = contents(vessel, ids);
        const changed = nextContents.length !== vessel.contents.length
            || nextContents.some((item, index) => item.chemicalId !== vessel.contents[index].chemicalId);
        return {...vessel, contents: nextContents,
            ...(changed ? {volume: {value: null, unit: 'mL' as const, evidence: 'unknown' as const},
                temperature: {value: null, unit: '°C' as const, evidence: 'unknown' as const},
                ph: {value: null, unit: 'pH' as const, evidence: 'unknown' as const}} : {})};
    };
    model = {...model, vessels: [
        updated(primary, first),
        ...(secondVisible ? [updated(secondary, second)] : [])
    ], selectedVesselId: 'primary'};
}

export function syncLegacy(patch: {selectedChemicals?: string[]; currentVessel?: string;
                                   secondVesselVisible?: boolean; glasswareType?: string | null}): void {
    if (!ready) return;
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
            model = {...model, vessels: model.vessels.map(item => item.id === vessel.id
                ? {...item, contents: item.contents.filter(content => desired.includes(content.chemicalId)),
                    ...(item.contents.some(content => !desired.includes(content.chemicalId))
                        ? {volume: {value: null, unit: 'mL' as const, evidence: 'unknown' as const},
                            temperature: {value: null, unit: '°C' as const, evidence: 'unknown' as const},
                            ph: {value: null, unit: 'pH' as const, evidence: 'unknown' as const}} : {})}
                : item)};
        }
    }
    if (patch.currentVessel || patch.glasswareType !== undefined) {
        const kind = patch.glasswareType || patch.currentVessel;
        if (kind) model = {...model, vessels: model.vessels.map(item => item.id === model.selectedVesselId
            ? {...item, kind} : item)};
    }
    if (patch.secondVesselVisible === true && !model.vessels.some(item => item.id === 'secondary')) {
        const secondary = emptyWorkbench('beaker').vessels[0];
        model = {...model, vessels: [...model.vessels, {...secondary, id: 'secondary'}]};
    }
    if (patch.secondVesselVisible === false) {
        model = {...model, vessels: model.vessels.filter(item => item.id !== 'secondary'),
            selectedVesselId: 'primary'};
    }
}
