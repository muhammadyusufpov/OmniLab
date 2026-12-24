// The workbench model contains facts about a setup. Canvas animation stays outside it.
import {pourFraction} from './interactionPhysics.js';

export type Evidence = 'measured' | 'calculated' | 'reference' | 'unknown';
export interface Quantity {
    value: number | null;
    unit: 'mol' | 'mL' | '°C' | 'pH';
    evidence: Evidence;
}
export interface Content {
    chemicalId: string;
    formula: string | null;
    phase: string | null;
    moles: Quantity;
}
export interface Vessel {
    id: string;
    kind: string;
    contents: Content[];
    volume: Quantity;
    temperature: Quantity;
    ph: Quantity;
    attachments: string[];
}
export interface WorkbenchState {
    version: 2;
    vessels: Vessel[];
    selectedVesselId: string;
    equipment: string[];
    lessons: Record<string, string>;
}
export const LESSON_STATE_KEYS = ['measuredGlassware:v1', 'manualGlassware:v1', 'physicalTools:v1',
    'experimentalApparatus:v1', 'measurementInstruments:v1'] as const;
export interface ChemicalRecord {
    id: string;
    formula?: string | null;
    physical_state?: string | null;
}
export interface Transition {
    state: WorkbenchState;
    supported: boolean;
    reason?: string;
}

const unknown = (unit: Quantity['unit']): Quantity => ({value: null, unit, evidence: 'unknown'});
const known = (value: number, unit: Quantity['unit']): Quantity => ({value, unit, evidence: 'measured'});

export function emptyWorkbench(kind = 'flask'): WorkbenchState {
    return {version: 2, selectedVesselId: 'primary', equipment: [], lessons: {}, vessels: [{
        id: 'primary', kind, contents: [], volume: unknown('mL'),
        temperature: unknown('°C'), ph: unknown('pH'), attachments: []
    }]};
}

function validQuantity(input: unknown, unit: Quantity['unit']): input is Quantity {
    if (!input || typeof input !== 'object') return false;
    const value = input as Partial<Quantity>;
    return value.unit === unit && ['measured', 'calculated', 'reference', 'unknown'].includes(value.evidence || '')
        && (value.value === null && value.evidence === 'unknown'
            || typeof value.value === 'number' && Number.isFinite(value.value)
                && value.evidence !== 'unknown'
                && value.value >= (unit === '°C' ? -273.15 : 0)
                && (unit !== 'pH' || value.value <= 14));
}

export function parseWorkbench(input: unknown, catalog: ReadonlyMap<string, ChemicalRecord>): WorkbenchState | null {
    if (!input || typeof input !== 'object') return null;
    const state = input as Partial<WorkbenchState>;
    if (state.version !== 2 || !Array.isArray(state.vessels) || state.vessels.length < 1
        || state.vessels.length > 8 || !Array.isArray(state.equipment)
        || state.equipment.length > 64 || state.equipment.some(item => typeof item !== 'string' || item.length > 100)
        || typeof state.selectedVesselId !== 'string') return null;
    const ids = new Set<string>();
    for (const vessel of state.vessels) {
        if (!vessel || typeof vessel.id !== 'string' || !vessel.id || vessel.id.length > 40
            || ids.has(vessel.id) || typeof vessel.kind !== 'string' || vessel.kind.length > 100
            || !Array.isArray(vessel.contents) || vessel.contents.length > 46
            || !Array.isArray(vessel.attachments) || vessel.attachments.length > 32
            || vessel.attachments.some(item => typeof item !== 'string' || item.length > 100)
            || !validQuantity(vessel.volume, 'mL') || !validQuantity(vessel.temperature, '°C')
            || !validQuantity(vessel.ph, 'pH')) return null;
        ids.add(vessel.id);
        const chemicals = new Set<string>();
        for (const content of vessel.contents) {
            if (!content || typeof content.chemicalId !== 'string' || !catalog.has(content.chemicalId)
                || chemicals.has(content.chemicalId) || !validQuantity(content.moles, 'mol')
                || (content.formula !== null && typeof content.formula !== 'string')
                || (content.phase !== null && typeof content.phase !== 'string')) return null;
            chemicals.add(content.chemicalId);
        }
    }
    const lessons = state.lessons ?? {};
    if (!lessons || typeof lessons !== 'object' || Array.isArray(lessons)
        || Object.entries(lessons).some(([key, value]) => !LESSON_STATE_KEYS.includes(key as typeof LESSON_STATE_KEYS[number])
            || typeof value !== 'string' || value.length > 60_000)) return null;
    return ids.has(state.selectedVesselId) ? structuredClone({...state, lessons} as WorkbenchState) : null;
}

export function fromLegacy(chemicals: readonly string[], kind: string, catalog: ReadonlyMap<string, ChemicalRecord>): WorkbenchState {
    const state = emptyWorkbench(kind);
    for (const chemicalId of chemicals) {
        if (!catalog.has(chemicalId)) continue;
        state.vessels[0].contents.push(contentFor(chemicalId, catalog));
    }
    return state;
}

function contentFor(chemicalId: string, catalog: ReadonlyMap<string, ChemicalRecord>): Content {
    const record = catalog.get(chemicalId);
    return {chemicalId, formula: record?.formula || null, phase: record?.physical_state || null, moles: unknown('mol')};
}

function changeVessel(state: WorkbenchState, id: string, change: (vessel: Vessel) => Vessel): WorkbenchState {
    return {...state, vessels: state.vessels.map(vessel => vessel.id === id ? change(vessel) : vessel)};
}

export function selectVessel(state: WorkbenchState, id: string): Transition {
    return state.vessels.some(vessel => vessel.id === id)
        ? {state: {...state, selectedVesselId: id}, supported: true}
        : {state, supported: false, reason: 'Vessel is not in this setup.'};
}

export function addChemical(state: WorkbenchState, vesselId: string, chemicalId: string,
                            catalog: ReadonlyMap<string, ChemicalRecord>): Transition {
    if (!catalog.has(chemicalId)) return {state, supported: false, reason: 'Unknown chemical.'};
    const vessel = state.vessels.find(item => item.id === vesselId);
    if (!vessel) return {state, supported: false, reason: 'Vessel is not in this setup.'};
    if (vessel.contents.some(item => item.chemicalId === chemicalId)) return {state, supported: true};
    return {state: changeVessel(state, vesselId, item => ({...item,
        contents: [...item.contents, contentFor(chemicalId, catalog)],
        volume: unknown('mL'), temperature: unknown('°C'), ph: unknown('pH')
    })), supported: true};
}

export function measure(state: WorkbenchState, vesselId: string, field: 'volume' | 'temperature' | 'ph',
                        value: number): Transition {
    const unit = {volume: 'mL', temperature: '°C', ph: 'pH'}[field] as Quantity['unit'];
    if (!Number.isFinite(value) || value < (field === 'temperature' ? -273.15 : 0)
        || field === 'temperature' && value > 5_000 || field === 'ph' && value > 14)
        return {state, supported: false, reason: 'Measurement is outside its valid range.'};
    if (!state.vessels.some(vessel => vessel.id === vesselId))
        return {state, supported: false, reason: 'Vessel is not in this setup.'};
    return {state: changeVessel(state, vesselId, vessel => ({...vessel, [field]: known(value, unit)})), supported: true};
}

export function transfer(state: WorkbenchState, fromId: string, toId: string, volumeMl: number): Transition {
    const from = state.vessels.find(vessel => vessel.id === fromId);
    const to = state.vessels.find(vessel => vessel.id === toId);
    if (!from || !to || fromId === toId || !Number.isFinite(volumeMl) || volumeMl <= 0)
        return {state, supported: false, reason: 'Choose two vessels and a positive measured volume.'};
    if (from.volume.value === null || volumeMl > from.volume.value)
        return {state, supported: false, reason: 'Measure the source volume before transferring.'};
    if (to.volume.value === null)
        return {state, supported: false, reason: 'Measure the destination volume before transferring.'};
    if (from.contents.some(content => content.phase !== 'liquid' && content.phase !== 'aqueous'))
        return {state, supported: false, reason: 'Measured pouring needs a homogeneous liquid or aqueous solution.'};
    if (to.contents.some(content => content.phase !== 'liquid' && content.phase !== 'aqueous'))
        return {state, supported: false, reason: 'The destination contains a solid or unsupported phase.'};
    const fraction = pourFraction(from.volume.value, volumeMl)!;
    const transferred = from.contents.map(content => ({...content, moles: content.moles.value === null
        ? unknown('mol') : {...content.moles, value: content.moles.value * fraction, evidence: 'calculated' as Evidence}}));
    const remaining = fraction === 1 ? [] : from.contents.map(content => ({...content, moles: content.moles.value === null
        ? unknown('mol') : {...content.moles, value: content.moles.value * (1 - fraction), evidence: 'calculated' as Evidence}}));
    const combined = [...to.contents];
    for (const content of transferred) {
        const index = combined.findIndex(existing => existing.chemicalId === content.chemicalId);
        if (index < 0) combined.push(content);
        else {
            const existing = combined[index];
            combined[index] = {...existing, moles: existing.moles.value === null || content.moles.value === null
                ? unknown('mol') : {value: existing.moles.value + content.moles.value, unit: 'mol', evidence: 'calculated'}};
        }
    }
    return {state: {...state, vessels: state.vessels.map(vessel => {
        if (vessel.id === fromId) return {...vessel, volume: known(from.volume.value! - volumeMl, 'mL'),
            temperature: unknown('°C'), ph: unknown('pH'), contents: remaining};
        if (vessel.id === toId) return {...vessel,
            volume: known(to.volume.value! + volumeMl, 'mL'),
            temperature: unknown('°C'), ph: unknown('pH'),
            contents: combined
        };
        return vessel;
    })}, supported: true};
}

export const pour = transfer;

export function attach(state: WorkbenchState, vesselId: string, equipmentId: string): Transition {
    if (!equipmentId || equipmentId.length > 100 || !state.vessels.some(vessel => vessel.id === vesselId))
        return {state, supported: false, reason: 'Choose a vessel and equipment.'};
    return {state: changeVessel(state, vesselId, vessel => ({...vessel,
        attachments: vessel.attachments.includes(equipmentId) ? vessel.attachments : [...vessel.attachments, equipmentId]
    })), supported: true};
}

export function stir(state: WorkbenchState, vesselId: string): Transition {
    return state.vessels.some(vessel => vessel.id === vesselId)
        ? {state, supported: true} : {state, supported: false, reason: 'Choose a vessel.'};
}

export function heat(state: WorkbenchState, vesselId: string): Transition {
    return {state, supported: false, reason: state.vessels.some(vessel => vessel.id === vesselId)
        ? 'No validated heat calculation is available for this setup.' : 'Choose a vessel.'};
}

export function cool(state: WorkbenchState, vesselId: string): Transition {
    return heat(state, vesselId);
}

export function filter(state: WorkbenchState, vesselId: string): Transition {
    return {state, supported: false, reason: state.vessels.some(vessel => vessel.id === vesselId)
        ? 'No validated filtration model is available for this setup.' : 'Choose a vessel.'};
}
