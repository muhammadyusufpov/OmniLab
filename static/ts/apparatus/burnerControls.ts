import * as config from '../configuration/config.js';

export function syncBurnerControls(): void {
    const state = config.getLabState();
    const panel = document.getElementById('burner-controls');
    if (!panel) return;
    panel.hidden = !state.burnerAttached;
    const power = document.getElementById('burner-power') as HTMLButtonElement | null;
    const gas = document.getElementById('burner-gas') as HTMLSelectElement | null;
    const air = document.getElementById('burner-air') as HTMLSelectElement | null;
    if (power) {
        power.textContent = state.burnerActive ? 'ON' : 'OFF';
        power.setAttribute('aria-label', state.burnerActive ? 'Turn burner off' : 'Turn burner on');
        power.setAttribute('aria-pressed', String(state.burnerActive));
    }
    if (gas) gas.value = state.burnerGasLevel || 'medium';
    if (air) air.value = state.burnerAirSetting || 'half';
    const status = document.getElementById('burner-status');
    if (status) status.textContent = !state.burnerActive
        ? 'Burner off. The vessel cools gradually.'
        : state.burnerAirSetting === 'closed'
            ? 'Yellow safety flame. Heating is weak and soot may form; switch to blue for heating.'
            : state.burnerAirSetting === 'open'
                ? 'Blue flame with inner cone. Heating depends on gas flow.'
                : 'Blue flame. Heating depends on gas flow.';
}

export function bindBurnerControls(): void {
    document.getElementById('burner-power')?.addEventListener('click', () => {
        const state = config.getLabState();
        if (!state.burnerAttached) return;
        config.updateLabState({ burnerActive: !state.burnerActive,
            burnerOffAtMs: state.burnerActive ? performance.now() : 0 });
        window.omnilabMarkLabDirty?.();
        syncBurnerControls();
        document.dispatchEvent(new Event('lab:burner-changed'));
    });
    document.getElementById('burner-gas')?.addEventListener('change', event => {
        const value = (event.target as HTMLSelectElement).value;
        if (value !== 'low' && value !== 'medium' && value !== 'high') return;
        config.updateLabState({ burnerGasLevel: value });
        window.omnilabMarkLabDirty?.();
        syncBurnerControls();
        document.dispatchEvent(new Event('lab:burner-changed'));
    });
    document.getElementById('burner-air')?.addEventListener('change', event => {
        const value = (event.target as HTMLSelectElement).value;
        if (value !== 'closed' && value !== 'half' && value !== 'open') return;
        config.updateLabState({ burnerAirSetting: value });
        window.omnilabMarkLabDirty?.();
        syncBurnerControls();
        document.dispatchEvent(new Event('lab:burner-changed'));
    });
    window.addEventListener('omnilab:apparatus-changed', syncBurnerControls);
    window.addEventListener('omnilab:glassware-selected', syncBurnerControls);
    document.addEventListener('lab:burner-changed', syncBurnerControls);
    syncBurnerControls();
}
