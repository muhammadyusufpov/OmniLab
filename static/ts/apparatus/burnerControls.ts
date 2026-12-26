import * as config from '../configuration/config.js';
import { burnerSupportY } from '../rendering/burner.js';

const gasSteps = ['low', 'medium', 'high'] as const;
const airSteps = ['closed', 'half', 'open'] as const;

function turn<T extends string>(steps: readonly T[], value: T, direction: number): T {
    const index = steps.indexOf(value);
    return steps[(index + direction + steps.length) % steps.length];
}

function setText(element: HTMLElement | null, value: string): void {
    if (element && element.textContent !== value) element.textContent = value;
}

export function syncBurnerControls(): void {
    const state = config.getLabState();
    const controls = document.getElementById('burner-controls');
    if (!controls || !config.canvas) return;
    controls.hidden = !state.burnerAttached;
    if (!state.burnerAttached) return;
    const centerX = state.standActive && state.standBaseType === 'Bunsen Burner'
        ? config.vesselCenterX() - state.vesselOffsetX + state.standOffsetX : config.vesselCenterX();
    controls.style.left = `${centerX - 60}px`;
    controls.style.top = `${burnerSupportY(config.canvas, state) + 90}px`;
    const power = document.getElementById('burner-power') as HTMLButtonElement;
    const gas = document.getElementById('burner-gas') as HTMLButtonElement;
    const air = document.getElementById('burner-air') as HTMLButtonElement;
    setText(power, state.burnerActive ? 'ON' : 'OFF');
    power.setAttribute('aria-label', state.burnerActive ? 'Turn burner off' : 'Turn burner on');
    power.setAttribute('aria-pressed', String(state.burnerActive));
    gas.setAttribute('aria-label', `Gas valve: ${state.burnerGasLevel}. Click to turn`);
    gas.setAttribute('title', `Gas valve: ${state.burnerGasLevel}. Click to turn`);
    gas.style.setProperty('--dial-angle', `${gasSteps.indexOf(state.burnerGasLevel) * 60 - 60}deg`);
    air.setAttribute('aria-label', `Air collar: ${state.burnerAirSetting === 'half' ? 'half open' : state.burnerAirSetting}. Click to turn`);
    air.setAttribute('title', `Air collar: ${state.burnerAirSetting}. Click to turn`);
    air.style.setProperty('--dial-angle', `${airSteps.indexOf(state.burnerAirSetting) * 60 - 60}deg`);
    const readout = document.getElementById('burner-readout');
    setText(readout, `GAS ${gasSteps.indexOf(state.burnerGasLevel) + 1} · AIR ${airSteps.indexOf(state.burnerAirSetting) + 1}`);
    const status = document.getElementById('burner-status');
    setText(status, `Burner ${state.burnerActive ? 'on' : 'off'}. Gas ${state.burnerGasLevel}. Air ${state.burnerAirSetting}.`);
}

function changeBurner(change: Partial<config.LabState>): void {
    config.updateLabState(change);
    window.omnilabMarkLabDirty?.();
    syncBurnerControls();
    document.dispatchEvent(new Event('lab:burner-changed'));
}

export function bindBurnerControls(): void {
    document.getElementById('burner-power')?.addEventListener('click', () => {
        const state = config.getLabState();
        if (!state.burnerAttached) return;
        changeBurner({burnerActive: !state.burnerActive,
            burnerOffAtMs: state.burnerActive ? performance.now() : 0});
    });
    for (const [id, steps, field] of [
        ['burner-gas', gasSteps, 'burnerGasLevel'],
        ['burner-air', airSteps, 'burnerAirSetting'],
    ] as const) {
        const button = document.getElementById(id);
        button?.addEventListener('click', event => {
            const state = config.getLabState();
            if (!state.burnerAttached) return;
            const direction = (event as MouseEvent).shiftKey ? -1 : 1;
            changeBurner({[field]: turn(steps, state[field], direction)});
        });
        button?.addEventListener('keydown', event => {
            const key = (event as KeyboardEvent).key;
            if (key !== 'ArrowLeft' && key !== 'ArrowDown' && key !== 'ArrowRight' && key !== 'ArrowUp') return;
            event.preventDefault();
            const state = config.getLabState();
            if (!state.burnerAttached) return;
            changeBurner({[field]: turn(steps, state[field], key === 'ArrowLeft' || key === 'ArrowDown' ? -1 : 1)});
        });
    }
    window.addEventListener('omnilab:apparatus-changed', syncBurnerControls);
    window.addEventListener('omnilab:glassware-selected', syncBurnerControls);
    window.addEventListener('resize', syncBurnerControls);
    document.addEventListener('lab:burner-changed', syncBurnerControls);
    syncBurnerControls();
}
