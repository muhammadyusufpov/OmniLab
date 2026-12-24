// Stable IDs for every selectable lab item. The existing catalog owns labels and
// lesson behavior; this registry records which item the workbench contains.
const glassware = [
    'Volumetric Flask', 'Round Bottom Flask', 'Florence Flask', 'Separatory Funnel',
    'Dropping Funnel', 'Reagent Bottle', 'Evaporating Dish', 'Crucible',
    'Mortar and Pestle', 'Condenser', 'Distillation Flask', 'Gas Collection Jar',
    'Petri Dish', 'Sample Vial', 'Desiccator'
];
const common = ['opt-flask', 'opt-tube', 'opt-beaker', 'opt-burner', 'opt-cylinder',
    'tool-clamp', 'tool-watch-glass', 'tool-pipette', 'tool-stir', 'tool-filter'];
const measurement = ['thermometer', 'probe', 'balance', 'ph', 'stopwatch', 'pressure', 'manometer'];
const experimental = ['burette', 'stand', 'stirrer', 'hotplate', 'centrifuge', 'vacuum',
    'reflux', 'waterbath', 'icebath', 'electrophoresis', 'chromatography', 'cell',
    'electrodes', 'sensor'];
export const WORKBENCH_ITEMS = new Set([
    ...glassware.map(name => `glassware:${name}`),
    ...common.map(id => `common:${id}`),
    ...measurement.map(id => `measurement:${id}`),
    ...experimental.map(id => `experimental:${id}`)
]);
export function isWorkbenchItem(id) { return WORKBENCH_ITEMS.has(id); }
//# sourceMappingURL=items.js.map