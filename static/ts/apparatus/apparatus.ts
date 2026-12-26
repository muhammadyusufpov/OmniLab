import * as config from '../configuration/config.js';
import { pourIntoLiquid } from '../rendering/liquidMotion.js';
import { removeStorageValue } from '../storage/storage.js';
import { canConnect, connectionReason, selectedApparatus } from './compatibility.js';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function announce(message: string): void {
    const status = document.getElementById('apparatus-status');
    if (status) status.textContent = message;
}

export function syncAccessoryButtons(): void {
    const state = config.getLabState();
    const selected: Record<string, boolean> = {
        'tool-clamp': state.clampActive,
        'tool-watch-glass': state.watchGlassActive,
        'opt-burner': state.burnerAttached
    };
    for (const [id, active] of Object.entries(selected)) {
        const button = document.getElementById(id);
        if (active) button?.classList.add('selected');
        else button?.classList.remove('selected');
        button?.setAttribute('aria-pressed', String(active));
    }
}

function toggleAccessory(type: 'clamp' | 'watch-glass'): void {
    const state = config.getLabState();
    if (!state.apparatusSelected) {
        announce('Choose a vessel first, then add compatible equipment.');
        return;
    }
    if (state.filterProgress > 0 && type !== 'clamp') {
        announce('Reset the setup before changing equipment after filtration.');
        return;
    }
    if (type === 'clamp') {
        const apparatus = state.filterProgress > 0 ? 'Filter funnel' : selectedApparatus(state);
        if (!canConnect('clamp_slot', apparatus)) {
            const reason = connectionReason('clamp_slot', apparatus);
            announce(reason);
            const status = document.getElementById('glassware-status');
            if (status) status.textContent = reason;
            return;
        }
        config.updateLabState({ clampActive: !state.clampActive });
        announce(state.clampActive ? 'Clamp stand removed.' : `Clamp stand holds ${apparatus} at its clamp slot.`);
        const status = document.getElementById('glassware-status');
        if (status) status.textContent = state.clampActive ? 'Clamp stand removed.' : `Clamp stand holds ${apparatus}.`;
    } else {
        if (state.currentVessel !== 'beaker') {
            announce('The watch glass cover fits the beaker only.');
            return;
        }
        if (state.burnerActive) {
            announce('Turn the burner off before adding the watch glass cover.');
            return;
        }
        config.updateLabState({
            watchGlassActive: !state.watchGlassActive,
            stirringUntil: state.watchGlassActive ? state.stirringUntil : 0
        });
        announce(state.watchGlassActive ? 'Watch glass cover removed.' : 'Watch glass covers the beaker. It is a visual setup aid.');
    }
    syncAccessoryButtons();
}

function syncPipetteButton(loaded: boolean): void {
    const button = document.getElementById('tool-pipette');
    if (!button) return;
    const label = button.querySelector<HTMLElement>('.apparatus-card-name');
    if (label) label.textContent = loaded ? 'Return pipette sample' : 'Pipette';
    button.setAttribute('aria-pressed', String(loaded));
}

function usePipette(): void {
    const state = config.getLabState();
    if (state.watchGlassActive) {
        announce('Remove the watch glass cover before using the pipette.');
        return;
    }
    if (state.filterProgress > 0) {
        announce('Reset the setup before taking another sample.');
        return;
    }
    if (state.pipetteAmount > 0) {
        config.updateLabState({ measuredVolumeMl: null });
        removeStorageValue(config.getLabStorageKey('savedPourVolumeMl'));
        config.updateLabState({
            pipetteAmount: 0,
            targetLiquidVol: state.targetLiquidVol + state.pipetteAmount,
            ...(!reducedMotion.matches ? pourIntoLiquid(state) : {})
        });
        syncPipetteButton(false);
        announce('The pipette returned its sample to the vessel. This is a visual technique, not a measured dose.');
    } else if (state.currentLiquidVol >= 12 && state.targetLiquidVol >= 12) {
        config.updateLabState({ measuredVolumeMl: null });
        removeStorageValue(config.getLabStorageKey('savedPourVolumeMl'));
        config.updateLabState({
            pipetteAmount: 12,
            targetLiquidVol: state.targetLiquidVol - 12
        });
        syncPipetteButton(true);
        announce('The pipette holds a small sample. Select it again to return the liquid. The volume is not calibrated.');
    } else {
        announce('Add a chemical before using the pipette.');
    }
}

function stir(): void {
    const state = config.getLabState();
    if (state.watchGlassActive) {
        announce('Remove the watch glass cover before stirring.');
        return;
    }
    if (state.currentLiquidVol <= 0 || state.filterProgress > 0) {
        announce('Add liquid to a vessel before stirring.');
        return;
    }
    config.updateLabState({ stirringUntil: reducedMotion.matches ? 0 : performance.now() + 2600 });
    announce('The glass rod stirs the liquid. Stirring does not change the shown reaction.');
}

function filter(): void {
    const state = config.getLabState();
    if (state.watchGlassActive) {
        announce('Remove the watch glass cover before filtering.');
        return;
    }
    if (state.burnerActive) {
        announce('Turn the burner off before using filter paper.');
        return;
    }
    if (!state.precipitateColor || state.currentLiquidVol <= 0 || state.filterProgress > 0 || state.currentLiquidVol < state.targetLiquidVol) {
        announce('Analyze a supported reaction that forms a precipitate before filtering.');
        return;
    }
    if (state.precipitateStartedAtMs > 0 && performance.now() - state.precipitateStartedAtMs < 6000) {
        announce('Let the visible solid settle before filtering.');
        return;
    }
    if (state.pipetteAmount > 0) {
        announce('Return the pipette sample before filtering.');
        return;
    }
    config.updateLabState({
        measuredVolumeMl: null,
        filterProgress: 0.001,
        stirringUntil: 0
    });
    removeStorageValue(config.getLabStorageKey('savedPourVolumeMl'));
    announce('Liquid passes through filter paper. The shown solid stays on the paper. Reset to try another setup.');
}

export function bindApparatusTools(): void {
    const actions: Record<string, () => void> = {
        'tool-clamp': () => toggleAccessory('clamp'),
        'tool-watch-glass': () => toggleAccessory('watch-glass'),
        'tool-pipette': usePipette,
        'tool-stir': stir,
        'tool-filter': filter
    };
    for (const [id, action] of Object.entries(actions)) {
        document.getElementById(id)?.addEventListener('click', event => {
            event.stopPropagation();
            if (id !== 'tool-clamp' && config.getLabState().glasswareType) {
                const status = document.getElementById('glassware-status');
                if (status) status.textContent = 'This accessory needs a supported setup for the selected glassware.';
                return;
            }
            action();
        });
    }
    document.getElementById('btn-reset-lab')?.addEventListener('click', () => {
        syncPipetteButton(false);
        syncAccessoryButtons();
        announce('Combine compatible equipment around one vessel. Heat and volumes are not measured. Results are educational results.');
    });
}

export function updateApparatus(now: number, elapsed: number): void {
    const state = config.getLabState();
    if (state.stirringUntil > now && !reducedMotion.matches) {
        config.updateLabState({
            liquidRippleVelocity: Math.min(90, state.liquidRippleVelocity + 65 * elapsed),
            waveTime: state.waveTime + 15 * elapsed
        });
    }
    if (state.filterProgress > 0 && state.filterProgress < 1) {
        const transfer = reducedMotion.matches
            ? state.currentLiquidVol
            : Math.min(state.currentLiquidVol, 42 * elapsed);
        const remaining = Math.max(0, state.currentLiquidVol - transfer);
        config.updateLabState({
            currentLiquidVol: remaining,
            targetLiquidVol: remaining,
            filteredLiquidVol: state.filteredLiquidVol + transfer,
            filterProgress: remaining === 0 ? 1 : Math.min(0.99, state.filterProgress + elapsed / 5)
        });
    }
}

export function drawApparatus(ctx: CanvasRenderingContext2D, cx: number, cy: number, state: config.LabState): void {
    const metal = state.theme === 'dark' ? '#a9bac8' : '#66798a';
    if (state.clampActive) {
        ctx.save();
        const holdingFunnel = state.filterProgress > 0;
        const x = cx + (holdingFunnel ? 220 : 94);
        const gripY = holdingFunnel ? cy - 20 : cy - 70;
        const steel = ctx.createLinearGradient(x - 44, 0, x + 44, 0);
        steel.addColorStop(0, '#4b6270');
        steel.addColorStop(.38, '#d6e4e9');
        steel.addColorStop(.65, '#819aa8');
        steel.addColorStop(1, '#405865');
        ctx.strokeStyle = steel;
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, cy + 108);
        ctx.lineTo(x, cy - 155);
        ctx.moveTo(x - 44, cy + 108);
        ctx.lineTo(x + 44, cy + 108);
        ctx.moveTo(x, gripY);
        ctx.lineTo(holdingFunnel ? cx + 174 : cx + 31, gripY);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.78)';
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.moveTo(x - 1.5, cy - 151);
        ctx.lineTo(x - 1.5, cy + 103);
        ctx.moveTo(x - 39, cy + 108);
        ctx.lineTo(x + 33, cy + 108);
        ctx.stroke();
        ctx.fillStyle = 'rgba(29,53,64,.2)';
        ctx.filter = 'blur(5px)';
        ctx.beginPath();
        ctx.ellipse(x + 5, cy + 112, 52, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.filter = 'none';
        ctx.fillStyle = steel;
        ctx.beginPath();
        ctx.roundRect(x - 44, cy + 104, 88, 9, 4);
        ctx.fill();
        ctx.strokeStyle = '#536b78';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#576b7b';
        ctx.beginPath();
        ctx.arc(x, gripY, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e7f3f5';
        ctx.beginPath();
        ctx.arc(x - 2, gripY - 2, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    if (state.watchGlassActive) {
        ctx.save();
        ctx.fillStyle = 'rgba(176,210,224,.34)';
        ctx.strokeStyle = metal;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(cx, cy - 83, 90, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx - 88, cy - 82);
        ctx.quadraticCurveTo(cx, cy - 64, cx + 88, cy - 82);
        ctx.strokeStyle = 'rgba(93,136,157,.65)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.8)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(cx, cy - 86, 84, 8, 0, 0, Math.PI);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy - 92, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
    }

    if (state.stirringUntil > performance.now() && state.currentLiquidVol > 0) {
        const swing = Math.sin(performance.now() / 150) * 11;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(67,107,125,.75)';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(cx + swing + 18, cy - 165);
        ctx.lineTo(cx - swing, cy + 78);
        ctx.stroke();
        ctx.strokeStyle = '#b8d6df';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(cx + swing + 18, cy - 165);
        ctx.lineTo(cx - swing, cy + 78);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx + swing + 15, cy - 159);
        ctx.lineTo(cx - swing - 3, cy + 71);
        ctx.stroke();
        ctx.restore();
    }

    if (state.pipetteAmount > 0) {
        ctx.save();
        const x = cx + 118;
        const y = cy - 132;
        ctx.fillStyle = '#44596b';
        ctx.beginPath();
        ctx.ellipse(x, y - 16, 14, 18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = config.hexToRgbA(state.liquidColor, 0.8);
        ctx.fillRect(x - 4, y + 72, 8, 30);
        const pipetteGlass = ctx.createLinearGradient(x - 5, 0, x + 5, 0);
        pipetteGlass.addColorStop(0, '#6e99aa');
        pipetteGlass.addColorStop(.45, '#f5fdff');
        pipetteGlass.addColorStop(1, '#7fa9b9');
        ctx.fillStyle = pipetteGlass;
        ctx.fillRect(x - 5, y, 10, 100);
        ctx.strokeStyle = '#78909d';
        ctx.lineWidth = 2;
        ctx.strokeRect(x - 5, y, 10, 100);
        ctx.beginPath();
        ctx.moveTo(x - 5, y + 100);
        ctx.lineTo(x, y + 115);
        ctx.lineTo(x + 5, y + 100);
        ctx.stroke();
        ctx.fillStyle = config.hexToRgbA(state.liquidColor, .7);
        ctx.fillRect(x - 3, y + 73, 6, 27);
        ctx.restore();
    }

    if (state.filterProgress > 0) {
        const x = cx + 145;
        const top = cy - 52;
        ctx.save();
        ctx.strokeStyle = '#668799';
        ctx.lineWidth = 3;
        const funnelGlass = ctx.createLinearGradient(x - 40, 0, x + 40, 0);
        funnelGlass.addColorStop(0, 'rgba(117,174,197,.54)');
        funnelGlass.addColorStop(.18, 'rgba(240,252,255,.5)');
        funnelGlass.addColorStop(.72, 'rgba(248,254,255,.13)');
        funnelGlass.addColorStop(1, 'rgba(107,161,184,.56)');
        ctx.fillStyle = funnelGlass;
        ctx.beginPath();
        ctx.moveTo(x - 40, top);
        ctx.lineTo(x - 7, top + 62);
        ctx.lineTo(x - 7, top + 86);
        ctx.lineTo(x + 7, top + 86);
        ctx.lineTo(x + 7, top + 62);
        ctx.lineTo(x + 40, top);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.8)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x - 33, top + 4);
        ctx.lineTo(x - 4, top + 62);
        ctx.stroke();
        ctx.fillStyle = '#f5f1e7';
        ctx.beginPath();
        ctx.moveTo(x - 34, top + 4);
        ctx.lineTo(x, top + 59);
        ctx.lineTo(x + 34, top + 4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = state.precipitateColor || '#ddd';
        ctx.beginPath();
        ctx.ellipse(x, top + 40, 12, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = config.hexToRgbA(state.liquidColor, 0.6);
        ctx.fillRect(x - 25, cy + 105 - Math.min(state.filteredLiquidVol, 65), 50, Math.min(state.filteredLiquidVol, 65));
        ctx.strokeStyle = '#78909d';
        ctx.beginPath();
        ctx.moveTo(x - 30, cy + 24);
        ctx.lineTo(x - 30, cy + 106);
        ctx.lineTo(x + 30, cy + 106);
        ctx.lineTo(x + 30, cy + 24);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(x, cy + 24, 30, 5, 0, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(221,243,249,.82)';
        ctx.stroke();
        if (state.filterProgress < 1) {
            ctx.strokeStyle = config.hexToRgbA(state.liquidColor, 0.7);
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(x, top + 86);
            ctx.lineTo(x, cy + 25);
            ctx.stroke();
        }
        ctx.restore();
    }
}
