import * as config from '../configuration/config.js';
import { captureLabSetupStarted } from '../analytics/analytics.js';
import { removeStorageValue } from '../storage/storage.js';
import { canConnect, connectionReason, selectedApparatus } from '../apparatus/compatibility.js';
import { standSelectionPatch } from '../apparatus/stand.js';

type ChemicalSelectionHandler = (name: string, color: string) => void;

const illustratedSamples = new Map<string, number>([
    ['H2O', 0], ['HCl', 1], ['NH3', 2], ['H2SO4', 3],
    ['HNO3', 4], ['CH3COOH', 5], ['CuSO4', 6], ['AgNO3', 7],
    ['H2O2', 8], ['HF', 9], ['HBr', 10], ['HI', 11],
    ['HgCl2', 12], ['CO2', 13], ['Na', 14], ['Zn', 15],
]);
const illustratedGases = new Map<string, number>([['CO', 0], ['H2S', 1], ['O3', 2]]);
const newlyAvailableSamples = new Map<string, number>([
    ['C12H22O11', 0], ['C6H12O6', 1], ['C6H8O7', 2], ['C6H10O5', 3],
    ['MIX-FOOD-COLOR', 4], ['BTB', 5], ['CALCITE', 6], ['GLY', 7],
]);

const chemicalGroups = [
    {title: 'Solids', sections: [
        {title: 'Metals', ids: ['Na', 'Fe', 'Cu', 'Zn']},
        {title: 'Nonmetals', ids: ['C']},
        {title: 'Hydroxides', ids: ['NaOH', 'KOH', 'Ca(OH)2']},
        {title: 'Salts and minerals', ids: ['NaCl', 'CuSO4', 'AgNO3', 'KI', 'KMnO4', 'Na2CO3', 'NaHCO3', 'BaCl2', 'AgCl', 'AlCl3', 'MgSO4', 'HgCl2', 'CALCITE']},
        {title: 'Organic solids', ids: ['C12H22O11', 'C6H12O6', 'C6H8O7', 'C6H10O5', 'GLY']},
    ]},
    {title: 'Liquids and aqueous solutions', sections: [
        {title: '', ids: ['H2O', 'H2SO4', 'HNO3', 'CH3COOH', 'H2O2', 'HCl', 'HF', 'HBr', 'HI', 'BTB', 'MIX-FOOD-COLOR']},
    ]},
    {title: 'Gases', sections: [
        {title: '', ids: ['Cl2', 'H2', 'O2', 'CO2', 'NH3', 'CO', 'NO2', 'H2S', 'O3']},
    ]},
];

function sampleIllustration(name: string, index: number, rows: number, file: string, columns = 4): HTMLElement {
    const frame = document.createElement('span');
    frame.className = 'chemical-card-photo chemical-card-illustration';
    frame.setAttribute('role', 'img');
    frame.setAttribute('aria-label', `Illustration of ${name} sample`);
    frame.style.backgroundImage = `url("${window.staticBaseUrl || '/static/'}images/${file}")`;
    frame.style.backgroundSize = `${columns * 100}% ${rows * 100}%`;
    frame.style.backgroundPosition = `${(index % columns) * 100 / (columns - 1)}% ${rows > 1 ? Math.floor(index / columns) * 100 / (rows - 1) : 0}%`;
    return frame;
}

function setChemicalFormula(element: HTMLElement, formula: string): void {
    for (const part of formula.split(/(\d+)/)) {
        if (!part) continue;
        if (/^\d+$/.test(part)) {
            const subscript = document.createElement('sub');
            subscript.textContent = part;
            element.append(subscript);
        } else {
            element.append(document.createTextNode(part));
        }
    }
}

export function buildChemicalMenu(onSelectChemical: ChemicalSelectionHandler): void {
    const container = document.getElementById('chem-matrix-target');
    if(!container) return;
    container.innerHTML = '';
    
    const state = config.getLabState();
    
    const cards = new Map<string, HTMLElement>();
    state.chemicalDatabase.forEach(chem => {
        const item = document.createElement('div');
        item.className = 'chemical-card-item';
        item.dataset.name = `${chem.id} ${chem.name}`;
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'chemical-card';
        card.setAttribute('draggable', 'true');
        card.setAttribute('id', `chem-item-${chem.id}`);
        card.setAttribute('data-name', chem.id);
        card.setAttribute('data-color', chem.color);
        card.setAttribute('aria-label', `Add ${chem.name} (${chem.id}) to the lab`);
        card.setAttribute(
            'aria-pressed',
            state.selectedChemicals.includes(chem.id) ? 'true' : 'false'
        );
        card.style.borderColor = chem.color;
        card.addEventListener('dragstart', (ev: DragEvent) => {
            if (ev.dataTransfer && ev.currentTarget) {
                ev.dataTransfer.setData(
                    "text",
                    (ev.currentTarget as HTMLElement).id
                );
            }
        });
        card.addEventListener('click', (ev: MouseEvent) => {
            ev.stopPropagation();
            onSelectChemical(chem.id, chem.color);
        });
        
        const symbol = document.createElement('span');
        symbol.className = 'chemical-symbol';
        symbol.style.color = chem.color;
        setChemicalFormula(symbol, chem.id);

        const chemicalName = document.createElement('span');
        chemicalName.className = 'chemical-name';
        setChemicalFormula(chemicalName, chem.name);

        const status = document.createElement('span');
        status.className = 'chemical-card-status';
        status.setAttribute('aria-hidden', 'true');
        status.hidden = true;

        const illustrationIndex = illustratedSamples.get(chem.id);
        const gasIndex = illustratedGases.get(chem.id);
        const newSampleIndex = newlyAvailableSamples.get(chem.id);
        if (illustrationIndex !== undefined) {
            card.appendChild(sampleIllustration(chem.name, illustrationIndex, 4, 'chemical-sample-illustrations.png'));
        } else if (gasIndex !== undefined) {
            card.appendChild(sampleIllustration(chem.name, gasIndex, 1, 'chemical-gas-illustrations.png', 3));
        } else if (newSampleIndex !== undefined) {
            card.appendChild(sampleIllustration(chem.name, newSampleIndex, 2, 'locked-chemical-illustrations.png'));
        } else if (chem.photo) {
            const photo = document.createElement('img');
            photo.className = 'chemical-card-photo';
            photo.src = `${window.staticBaseUrl || '/static/'}${chem.photo}`;
            photo.alt = `${chem.name} sample`;
            photo.loading = 'lazy';
            card.appendChild(photo);
        } else {
            const missing = document.createElement('span');
            missing.className = 'chemical-card-photo chemical-card-photo-missing';
            missing.textContent = 'Photo unavailable';
            card.appendChild(missing);
        }
        card.append(symbol, chemicalName, status);
        const details = document.createElement('a');
        const target = `${window.chemicalInventoryUrl || '/chemicals/'}#chemical-${chem.id.toLowerCase()}`;
        details.href = window.chemicalInventorySignInUrl
            ? `${window.chemicalInventorySignInUrl}?next=${encodeURIComponent(target)}`
            : target;
        details.className = 'chemical-card-details';
        details.textContent = 'View details';
        details.setAttribute('aria-label', `View ${chem.name} in Chemicals Inventory`);
        details.addEventListener('click', event => event.stopPropagation());
        item.append(card, details);
        cards.set(chem.id, item);
    });

    for (const group of chemicalGroups) {
        const groupNode = document.createElement('section');
        groupNode.className = 'chemical-group';
        const heading = document.createElement('h3');
        heading.textContent = group.title;
        groupNode.append(heading);
        for (const section of group.sections) {
            const sectionNode = document.createElement('div');
            sectionNode.className = 'chemical-subgroup';
            if (section.title) {
                const label = document.createElement('h4');
                label.textContent = section.title;
                sectionNode.append(label);
            }
            const grid = document.createElement('div');
            grid.className = 'chemical-grid';
            for (const id of section.ids) {
                const card = cards.get(id);
                if (card) { grid.append(card); cards.delete(id); }
            }
            sectionNode.append(grid);
            groupNode.append(sectionNode);
        }
        container.append(groupNode);
    }
    if (cards.size) {
        const group = document.createElement('section');
        group.className = 'chemical-group';
        const heading = document.createElement('h3');
        heading.textContent = 'Other chemicals';
        const grid = document.createElement('div');
        grid.className = 'chemical-grid';
        grid.append(...cards.values());
        group.append(heading, grid);
        container.append(group);
    }

    refreshChemicalMenuGuidance();
}

function chemicalDisplayName(chemicalId: string): string {
    const chemical = config.getLabState().chemicalDatabase.find(
        item => item.id === chemicalId
    );
    return chemical?.name || chemicalId;
}

export function refreshChemicalMenuGuidance(): void {
    const state = config.getLabState();
    const selectedChemicals = state.selectedChemicals;
    const selectedChemical = selectedChemicals.length === 1
        ? selectedChemicals[0]
        : null;
    const compatiblePartners = new Set(
        selectedChemical
            ? config.getCompatibleReactionPartners(selectedChemical)
            : []
    );
    const selectedName = selectedChemical
        ? chemicalDisplayName(selectedChemical)
        : '';

    document.querySelectorAll<HTMLButtonElement>('#chem-matrix-target .chemical-card').forEach(card => {
        const chemicalId = card.getAttribute('data-name') || '';
        const isSelected = selectedChemicals.includes(chemicalId);
        const isCompatible = compatiblePartners.has(chemicalId)
            && (!window.firstExperiment || chemicalId === 'Cl2');
        const chemical = state.chemicalDatabase.find(item => item.id === chemicalId);
        const status = card.querySelector<HTMLElement>('.chemical-card-status');

        card.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
        card.classList.toggle('compatible-partner', isCompatible);
        card.setAttribute(
            'aria-label',
            isCompatible
                ? `Add ${chemical?.name || chemicalId} (${chemicalId}) to the lab. Compatible with ${selectedName}.`
                : isSelected
                    ? `${chemical?.name || chemicalId} (${chemicalId}) is selected.`
                    : `Add ${chemical?.name || chemicalId} (${chemicalId}) to the lab`
        );

        if (status) {
            status.hidden = !isSelected && !isCompatible;
            status.textContent = isSelected ? 'Selected' : isCompatible ? 'Compatible' : '';
        }
    });
}

export function setupSearchFunction(): void {
    const searchInput = document.getElementById('chem-search-input') as HTMLInputElement | null;
    if (!searchInput) return;

    searchInput.addEventListener('input', function(this: HTMLInputElement) {
        const value = this.value.toLowerCase().trim();
        const cards = document.querySelectorAll('#chem-matrix-target .chemical-card-item');

        cards.forEach(cardNode => {
            const card = cardNode as HTMLElement;
            const name = (card.dataset.name || '').toLowerCase();
            card.hidden = !name.includes(value);
        });
        document.querySelectorAll<HTMLElement>('#chem-matrix-target .chemical-subgroup').forEach(section => {
            section.hidden = !section.querySelector('.chemical-card-item:not([hidden])');
        });
        document.querySelectorAll<HTMLElement>('#chem-matrix-target .chemical-group').forEach(group => {
            group.hidden = !group.querySelector('.chemical-card-item:not([hidden])');
        });
    });

    searchInput.addEventListener('click', function(e: MouseEvent) {
        e.stopPropagation();
    });
}

export function toggleCustomPopover(event: MouseEvent, panelId: string): void {
    event.stopPropagation();
    const target = document.getElementById(`sub-panel-${panelId}`);
    if (!target) return;
    
    const isAlreadyOpen = target.style.display === 'block';

    if (isAlreadyOpen) {
        closeAllPopovers();
        return;
    }

    openCustomPopover(panelId);
}

export function openCustomPopover(
    panelId: string,
    focusDefault: boolean = true
): void {
    const target = document.getElementById(`sub-panel-${panelId}`);
    const trigger = document.getElementById(`trigger-${panelId}`);
    if (!target || !trigger) return;

    closeAllPopovers();
    target.style.display = 'block';
    if (panelId === 'chemicals') {
        const backdrop = document.getElementById('lab-catalog-backdrop');
        if (backdrop) backdrop.hidden = false;
    }
    trigger.classList.add('active');
    trigger.setAttribute('aria-expanded', 'true');

    if (focusDefault) {
        if (panelId === 'chemicals') {
            setTimeout(() => { 
                const input = document.getElementById('chem-search-input') as HTMLInputElement | null;
                if (input) input.focus(); 
            }, 50);
        } else if (panelId === 'apparatus') {
            setTimeout(() => {
                const option = target.querySelector<HTMLButtonElement>(
                    '.apparatus-option-card.selected, .apparatus-option-card'
                );
                option?.focus();
            }, 50);
        }
    }
}

export function closeAllPopovers(): void {
    const chemicalPanel = document.getElementById('sub-panel-chemicals');
    if (chemicalPanel?.style.display === 'block') {
        const backdrop = document.getElementById('lab-catalog-backdrop');
        if (backdrop) backdrop.hidden = true;
    }
    document.querySelectorAll('.floating-popover-panel').forEach(p => {
        (p as HTMLElement).style.display = 'none';
    });
    document.querySelectorAll('.toolbar-trigger-btn').forEach(b => {
        (b as HTMLElement).classList.remove('active');
        b.setAttribute('aria-expanded', 'false');
    });
}

export function selectVessel(type: 'flask' | 'beaker' | 'tube' | 'cylinder' | 'burner'): void {
    const state = config.getLabState();
    
    if (type === 'burner') {
        const status = document.getElementById('apparatus-status');
        const apparatus = selectedApparatus(state);
        if (!canConnect('heat_zone', apparatus)) {
            const reason = connectionReason('heat_zone', apparatus);
            if (status) status.textContent = reason;
            const glasswareStatus = document.getElementById('glassware-status');
            if (glasswareStatus) glasswareStatus.textContent = reason;
            return;
        }
        if (state.watchGlassActive || state.filterProgress > 0) {
            if (status) status.textContent = 'Remove the cover and filter paper before lighting the burner.';
            return;
        }
        if (state.standActive && state.standBaseType && state.standBaseType !== 'Bunsen Burner') {
            if (status) status.textContent = 'Detach the vessel from the stand base before placing a burner there.';
            return;
        }
        const attached = !state.burnerAttached;
        // Attaching a burner never ignites it. The student lights it on the device.
        const isActive = false;
        const glasswareStatus = document.getElementById('glassware-status');
        if (glasswareStatus) glasswareStatus.textContent = '';
        window.omnilabMarkLabDirty?.();
        if (attached) removeStorageValue(config.getLabStorageKey('savedPourVolumeMl'));
        config.updateLabState({ burnerActive: isActive, burnerAttached: attached,
            ...(state.standActive ? {standBaseType: attached ? 'Bunsen Burner' : null, standBaseSample: null} : {}),
            burnerOffAtMs: state.burnerActive ? performance.now() : 0, apparatusSelected: true,
            measuredVolumeMl: attached ? null : state.measuredVolumeMl });
        document.dispatchEvent(new Event('lab:burner-changed'));
        if (status) status.textContent = attached
            ? 'Burner attached and off. Use the switch, gas valve, and air collar on the burner.'
            : 'Burner removed. The sample cools gradually; evaporated water stays gone.';
        
        const burnerCard = document.getElementById('opt-burner');
        if (burnerCard) {
            burnerCard.classList.toggle('selected', attached);
            burnerCard.setAttribute('aria-pressed', attached ? 'true' : 'false');
        }
    } else {
        if (state.apparatusSelected && (state.currentVessel !== type || state.glasswareType)) window.omnilabMarkLabDirty?.();
        const glasswareStatus = document.getElementById('glassware-status');
        if (glasswareStatus) glasswareStatus.textContent = '';
        const mixture = document.getElementById('current-mixture');
        if (mixture && state.selectedChemicals.length === 0) mixture.textContent = 'Empty Vessel';
        const changedVessel = state.currentVessel !== type || !!state.glasswareType;
        if (changedVessel) removeStorageValue(config.getLabStorageKey('savedPourVolumeMl'));
        config.updateLabState({
            currentVessel: type,
            ...standSelectionPatch(state, ({flask: 'Erlenmeyer Flask', beaker: 'Laboratory Beaker', tube: 'Graduated Test Tube', cylinder: 'Graduated Cylinder'} as const)[type]),
            measuredVolumeMl: changedVessel ? null : state.measuredVolumeMl,
            glasswareType: null,
            apparatusSelected: true,
            clampActive: !changedVessel && canConnect('clamp_slot', selectedApparatus(state)) && state.clampActive,
            watchGlassActive: type === 'beaker' && state.watchGlassActive,
            burnerActive: (!changedVessel || state.standBaseType === 'Bunsen Burner') && canConnect('heat_zone', ({flask: 'Erlenmeyer Flask', beaker: 'Laboratory Beaker', tube: 'Graduated Test Tube', cylinder: 'Graduated Cylinder'} as const)[type]) && state.burnerActive,
            burnerAttached: (!changedVessel || state.standBaseType === 'Bunsen Burner') && canConnect('heat_zone', ({flask: 'Erlenmeyer Flask', beaker: 'Laboratory Beaker', tube: 'Graduated Test Tube', cylinder: 'Graduated Cylinder'} as const)[type]) && state.burnerAttached
        });
        removeStorageValue(config.getLabStorageKey('savedGlasswareType'));
        window.dispatchEvent(new CustomEvent('omnilab:glassware-selected', {
            detail: { type: type === 'cylinder' ? 'Graduated Cylinder' : null }
        }));
        for (const [id, active] of Object.entries({
            'tool-clamp': !changedVessel && canConnect('clamp_slot', selectedApparatus(state)) && state.clampActive,
            'tool-watch-glass': type === 'beaker' && state.watchGlassActive,
            'opt-burner': !changedVessel && canConnect('heat_zone', selectedApparatus(state)) && state.burnerAttached
        })) {
            const button = document.getElementById(id);
            if (active) button?.classList.add('selected');
            else button?.classList.remove('selected');
            button?.setAttribute('aria-pressed', String(active));
        }
        document.querySelectorAll('.apparatus-option-card[id^="opt-"]').forEach(c => {
            if (c.id !== 'opt-burner') {
                (c as HTMLElement).classList.remove('selected');
                c.setAttribute('aria-pressed', 'false');
            }
        });
        const targetCard = document.getElementById(`opt-${type}`);
        if (targetCard) {
            targetCard.classList.add('selected');
            targetCard.setAttribute('aria-pressed', 'true');
        }
    }

    const updatedState = config.getLabState();
    window.dispatchEvent(new Event('omnilab:apparatus-changed'));
    captureLabSetupStarted({
        vessel: updatedState.currentVessel,
        burner_active: updatedState.burnerActive,
        ...config.getLabEntryAttribution()
    });
    closeAllPopovers();
}

export function toggleTheme(): void {
    const html = document.documentElement;
    const newTheme = html.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    html.setAttribute('data-theme', newTheme);
    const themeButton = document.getElementById('trigger-theme');
    const nextTheme = newTheme === 'light' ? 'dark' : 'light';
    themeButton?.setAttribute('aria-label', `Switch to ${nextTheme} theme`);
    themeButton?.setAttribute('title', `Switch to ${nextTheme} theme`);
    config.updateLabState({ theme: newTheme });
    closeAllPopovers();
}

export function resizeCanvas(): void {
    if(!config.canvas || !config.canvas.parentElement) return;
    config.canvas.width = config.canvas.parentElement.clientWidth;
    config.canvas.height = config.canvas.parentElement.clientHeight;
}
