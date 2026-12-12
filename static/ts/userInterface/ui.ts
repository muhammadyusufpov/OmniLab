import * as config from '../configuration/config.js';
import { captureLabSetupStarted } from '../analytics/analytics.js';

type ChemicalSelectionHandler = (name: string, color: string) => void;

const illustratedSamples = new Map<string, number>([
    ['H2O', 0], ['HCl', 1], ['NH3', 2], ['H2SO4', 3],
    ['HNO3', 4], ['CH3COOH', 5], ['CuSO4', 6], ['AgNO3', 7],
    ['H2O2', 8], ['HF', 9], ['HBr', 10], ['HI', 11],
    ['HgCl2', 12], ['CO2', 13], ['Na', 14], ['Zn', 15],
]);
const illustratedGases = new Map<string, number>([['CO', 0], ['H2S', 1], ['O3', 2]]);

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

export function buildChemicalMenu(onSelectChemical: ChemicalSelectionHandler): void {
    const container = document.getElementById('chem-matrix-target');
    if(!container) return;
    container.innerHTML = '';
    
    const state = config.getLabState();
    
    state.chemicalDatabase.forEach(chem => {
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
        symbol.textContent = chem.id;

        const chemicalName = document.createElement('span');
        chemicalName.className = 'chemical-name';
        chemicalName.textContent = chem.name;

        const status = document.createElement('span');
        status.className = 'chemical-card-status';
        status.setAttribute('aria-hidden', 'true');
        status.hidden = true;

        const illustrationIndex = illustratedSamples.get(chem.id);
        const gasIndex = illustratedGases.get(chem.id);
        if (illustrationIndex !== undefined) {
            card.appendChild(sampleIllustration(chem.name, illustrationIndex, 4, 'chemical-sample-illustrations.png'));
        } else if (gasIndex !== undefined) {
            card.appendChild(sampleIllustration(chem.name, gasIndex, 1, 'chemical-gas-illustrations.png', 3));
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
        container.appendChild(card);
    });

    refreshChemicalMenuGuidance();
}

export async function buildLockedChemicalReference(url: string): Promise<void> {
    const container = document.getElementById('locked-chemical-grid');
    if (!container) return;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Locked chemicals unavailable: ${response.status}`);
    const chemicals: {id: string; name: string; photo: string}[] = await response.json();
    container.replaceChildren();
    chemicals.forEach((chemical, index) => {
        const card = document.createElement('div');
        card.className = 'chemical-card locked-chemical';
        card.dataset.name = `${chemical.id} ${chemical.name}`;
        card.setAttribute('aria-label', `${chemical.name} (${chemical.id}), unavailable in the lab`);
        if (index < 8) {
            card.appendChild(sampleIllustration(chemical.name, index, 2, 'locked-chemical-illustrations.png'));
        } else if (chemical.photo) {
            const photo = document.createElement('img');
            photo.className = 'chemical-card-photo';
            photo.src = `${window.staticBaseUrl || '/static/'}${chemical.photo}`;
            photo.alt = `${chemical.name} sample`;
            photo.loading = 'lazy';
            card.appendChild(photo);
        } else {
            const missing = document.createElement('span');
            missing.className = 'chemical-card-photo chemical-card-photo-missing';
            missing.textContent = 'Photo unavailable';
            card.appendChild(missing);
        }
        const lock = document.createElement('span');
        lock.className = 'chemical-lock';
        lock.setAttribute('aria-hidden', 'true');
        lock.innerHTML = '<svg viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>';
        const symbol = document.createElement('span');
        symbol.className = 'chemical-symbol';
        symbol.textContent = chemical.id;
        const name = document.createElement('span');
        name.className = 'chemical-name';
        name.textContent = chemical.name;
        card.append(lock, symbol, name);
        container.appendChild(card);
    });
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
        const cards = document.querySelectorAll('.chemical-card');

        cards.forEach(cardNode => {
            const card = cardNode as HTMLElement;
            const id = card.getAttribute('data-name') ? card.getAttribute('data-name')!.toLowerCase() : '';
            const fullName = card.textContent ? card.textContent.toLowerCase() : '';

            if (id.includes(value) || fullName.includes(value)) {
                card.style.display = 'block';
            } else {
                card.style.display = 'none';
            }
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
        if (state.glasswareType) {
            const glasswareStatus = document.getElementById('glassware-status');
            if (glasswareStatus) glasswareStatus.textContent = 'Heating is not calculated for this glassware setup.';
            return;
        }
        if (state.watchGlassActive || state.filterProgress > 0) {
            if (status) status.textContent = 'Remove the cover and filter paper before lighting the burner.';
            return;
        }
        const isActive = !state.burnerActive;
        config.updateLabState({ burnerActive: isActive, apparatusSelected: true });
        if (status) status.textContent = isActive
            ? 'Burner lit. Temperature and boiling are not calculated; reaction results use selected chemicals only.'
            : 'Burner off. No heat outcome is inferred.';
        
        const burnerCard = document.getElementById('opt-burner');
        if (burnerCard) {
            burnerCard.classList.toggle('selected', isActive);
            burnerCard.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        }
    } else {
        const glasswareStatus = document.getElementById('glassware-status');
        if (glasswareStatus) glasswareStatus.textContent = '';
        const mixture = document.getElementById('current-mixture');
        if (mixture && state.selectedChemicals.length === 0) mixture.textContent = 'Empty Vessel';
        const canUseClamp = type === 'tube' || type === 'cylinder';
        config.updateLabState({
            currentVessel: type,
            glasswareType: null,
            apparatusSelected: true,
            clampActive: canUseClamp && state.clampActive,
            watchGlassActive: type === 'beaker' && state.watchGlassActive,
            burnerActive: state.burnerActive
        });
        window.dispatchEvent(new CustomEvent('omnilab:glassware-selected', {
            detail: { type: type === 'cylinder' ? 'Graduated Cylinder' : null }
        }));
        for (const [id, active] of Object.entries({
            'tool-clamp': canUseClamp && state.clampActive,
            'tool-watch-glass': type === 'beaker' && state.watchGlassActive,
            'opt-burner': state.burnerActive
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
