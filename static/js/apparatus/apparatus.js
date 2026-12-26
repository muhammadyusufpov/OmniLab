import * as config from '../configuration/config.js';
import { pourIntoLiquid } from '../rendering/liquidMotion.js';
import { removeStorageValue } from '../storage/storage.js';
import { canConnect, connectionReason, selectedApparatus } from './compatibility.js';
import { attachToStand, standCanDrain, standSlotFor, currentStandSample, standTransferStep } from './stand.js';
import { drawGlassware } from '../rendering/glassware.js';
import { drawBurner, burnerSupportY } from '../rendering/burner.js';
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
function announce(message) {
    const status = document.getElementById('apparatus-status');
    if (status)
        status.textContent = message;
}
export function syncAccessoryButtons() {
    const state = config.getLabState();
    const selected = {
        'tool-clamp': state.standActive,
        'tool-watch-glass': state.watchGlassActive,
        'opt-burner': state.burnerAttached
    };
    for (const [id, active] of Object.entries(selected)) {
        const button = document.getElementById(id);
        if (active)
            button?.classList.add('selected');
        else
            button?.classList.remove('selected');
        button?.setAttribute('aria-pressed', String(active));
    }
}
function toggleAccessory(type) {
    const state = config.getLabState();
    if (!state.apparatusSelected && type !== 'clamp') {
        announce('Choose a vessel first, then add compatible equipment.');
        return;
    }
    if (state.filterProgress > 0 && type !== 'clamp') {
        announce('Reset the setup before changing equipment after filtration.');
        return;
    }
    if (type === 'clamp') {
        const apparatus = selectedApparatus(state);
        if (!apparatus) {
            config.updateLabState({ standActive: !state.standActive });
            announce(state.standActive ? 'Stand removed.' : 'Stand placed. Choose a vessel, then select the stand again to attach it.');
            syncAccessoryButtons();
            return;
        }
        if (!canConnect('clamp_slot', apparatus) && !canConnect('base_slot', apparatus)) {
            const reason = connectionReason('clamp_slot', apparatus);
            announce(reason);
            const status = document.getElementById('glassware-status');
            if (status)
                status.textContent = reason;
            return;
        }
        const attachment = attachToStand(state, apparatus);
        const detached = attachment.patch.standBaseType === null || attachment.patch.standClampType === null;
        config.updateLabState({ ...attachment.patch,
            ...(detached ? { vesselOffsetX: state.standOffsetX,
                vesselOffsetY: state.standOffsetY - (attachment.patch.standClampType === null ? state.standHeight : 0) } : {}),
            clampActive: attachment.patch.standClampType === undefined
                ? !!state.standClampType : !!attachment.patch.standClampType });
        announce(attachment.message);
        const status = document.getElementById('glassware-status');
        if (status)
            status.textContent = attachment.message;
    }
    else {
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
function syncPipetteButton(loaded) {
    const button = document.getElementById('tool-pipette');
    if (!button)
        return;
    const label = button.querySelector('.apparatus-card-name');
    if (label)
        label.textContent = loaded ? 'Return pipette sample' : 'Pipette';
    button.setAttribute('aria-pressed', String(loaded));
}
function usePipette() {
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
    }
    else if (state.currentLiquidVol >= 12 && state.targetLiquidVol >= 12) {
        config.updateLabState({ measuredVolumeMl: null });
        removeStorageValue(config.getLabStorageKey('savedPourVolumeMl'));
        config.updateLabState({
            pipetteAmount: 12,
            targetLiquidVol: state.targetLiquidVol - 12
        });
        syncPipetteButton(true);
        announce('The pipette holds a small sample. Select it again to return the liquid. The volume is not calibrated.');
    }
    else {
        announce('Add a chemical before using the pipette.');
    }
}
function stir() {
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
function filter() {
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
export function bindApparatusTools() {
    const actions = {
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
                if (status)
                    status.textContent = 'This accessory needs a supported setup for the selected glassware.';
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
    document.getElementById('stand-lower')?.addEventListener('click', () => adjustStandHeight(-10));
    document.getElementById('stand-raise')?.addEventListener('click', () => adjustStandHeight(10));
    document.getElementById('stand-valve')?.addEventListener('click', () => {
        const state = config.getLabState();
        if (!standCanDrain(state)) {
            announce('Align a funnel or burette above a beaker or Erlenmeyer flask.');
            return;
        }
        config.updateLabState({ standValveOpen: !state.standValveOpen });
        announce(state.standClampType === 'Filter funnel'
            ? state.standValveOpen ? 'Filtering stopped.' : 'Filtering started. Liquid passes into the vessel below; visible solids stay on the paper.'
            : state.standValveOpen ? 'Stopcock closed.'
                : 'Stopcock open. Liquid flows into the vessel below.');
    });
    document.getElementById('stand-remove')?.addEventListener('click', () => {
        const state = config.getLabState();
        if (state.standBaseType || state.standClampType) {
            announce('Detach both tools before removing the stand.');
            return;
        }
        config.updateLabState({ standActive: false, standBaseType: null, standClampType: null,
            standBaseSample: null, standClampSample: null, standValveOpen: false, clampActive: false });
        syncAccessoryButtons();
        announce('Stand removed. Select it again to place it.');
    });
}
function adjustStandHeight(change) {
    const state = config.getLabState();
    if (!state.standActive)
        return;
    const standHeight = Math.max(170, Math.min(240, state.standHeight + change));
    config.updateLabState({ standHeight, standValveOpen: false });
    announce(`Bosshead height ${standHeight}. Align the outlet above the lower vessel.`);
}
export function positionStandControls() {
    const panel = document.getElementById('stand-controls');
    if (!panel || !config.canvas)
        return;
    const state = config.getLabState();
    panel.hidden = !state.standActive;
    if (state.standActive) {
        const canvas = config.canvas;
        const scaleX = canvas.clientWidth / canvas.width;
        const scaleY = canvas.clientHeight / canvas.height;
        const rodX = config.vesselCenterX() - state.vesselOffsetX + state.standOffsetX + 150;
        const bossY = canvas.height / 2 + 50 + state.standOffsetY - state.standHeight;
        panel.style.left = `${Math.max(8, Math.min(canvas.clientWidth - 210, rodX * scaleX + 12))}px`;
        panel.style.top = `${Math.max(8, Math.min(canvas.clientHeight - 45, bossY * scaleY - 14))}px`;
    }
    const valve = document.getElementById('stand-valve');
    if (valve) {
        valve.hidden = !state.standClampType || !['Filter funnel', 'Separatory Funnel', 'Dropping Funnel', 'Burette'].includes(state.standClampType);
        valve.textContent = state.standClampType === 'Filter funnel'
            ? state.standValveOpen ? 'Stop filtering' : 'Start filtering'
            : state.standValveOpen ? 'Close stopcock' : 'Open stopcock';
        valve.setAttribute('aria-disabled', String(!standCanDrain(state)));
    }
}
export function updateApparatus(now, elapsed) {
    const state = config.getLabState();
    if (state.standValveOpen)
        config.updateLabState(standTransferStep(state, elapsed));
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
function drawSimpleStandVessel(ctx, cx, cy, state, type, volume, color) {
    const flask = type === 'Erlenmeyer Flask';
    const tube = type === 'Graduated Test Tube';
    const half = tube ? 27 : flask ? 83 : 78;
    const path = new Path2D(flask
        ? `M ${cx - 20} ${cy - 80} L ${cx + 20} ${cy - 80} L ${cx + 20} ${cy - 34} L ${cx + half} ${cy + 94} Q ${cx + half} ${cy + 100} ${cx + half - 10} ${cy + 100} L ${cx - half + 10} ${cy + 100} Q ${cx - half} ${cy + 100} ${cx - half} ${cy + 94} L ${cx - 20} ${cy - 34} Z`
        : `M ${cx - half} ${cy - 80} L ${cx + half} ${cy - 80} L ${cx + half} ${cy + 88} Q ${cx + half} ${cy + 100} ${cx + half - 10} ${cy + 100} L ${cx - half + 10} ${cy + 100} Q ${cx - half} ${cy + 100} ${cx - half} ${cy + 88} Z`);
    ctx.save();
    ctx.fillStyle = 'rgba(198,229,238,.24)';
    ctx.strokeStyle = state.theme === 'dark' ? '#b5d8e7' : '#577c90';
    ctx.lineWidth = 3;
    ctx.fill(path);
    if (volume > 0) {
        ctx.save();
        ctx.clip(path);
        ctx.fillStyle = config.hexToRgbA(color, .56);
        ctx.fillRect(cx - half, cy + 100 - Math.min(150, volume), half * 2, Math.min(150, volume));
        ctx.restore();
    }
    ctx.stroke(path);
    ctx.strokeStyle = 'rgba(255,255,255,.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - half + 8, cy + 20);
    ctx.lineTo(cx - half + 8, cy + 75);
    ctx.stroke();
    ctx.restore();
}
export function drawStandAttachments(ctx, cx, baseCy, state) {
    if (!state.standActive)
        return;
    const active = selectedApparatus(state);
    for (const slot of ['base', 'clamp']) {
        const type = slot === 'base' ? state.standBaseType : state.standClampType;
        if (!type || type === active)
            continue;
        const cy = slot === 'base' ? baseCy : baseCy - state.standHeight;
        if (type === 'Bunsen Burner') {
            if (state.burnerAttached && state.standClampType === active)
                continue;
            drawBurner(ctx, cx, burnerSupportY(ctx.canvas, state), state, performance.now());
            continue;
        }
        const sample = slot === 'base' ? state.standBaseSample : state.standClampSample;
        if (['Laboratory Beaker', 'Erlenmeyer Flask', 'Graduated Test Tube'].includes(type)) {
            drawSimpleStandVessel(ctx, cx, cy, state, type, sample?.volume || 0, sample?.color || '#3399ff');
        }
        else {
            drawGlassware(ctx, cx, cy, { ...state, glasswareType: type,
                selectedChemicals: sample?.chemicals || [], currentLiquidVol: sample?.volume || 0,
                targetLiquidVol: sample?.targetVolume || 0, liquidColor: sample?.color || '#3399ff',
                precipitateColor: sample?.precipitateColor || null }, slot === 'clamp');
        }
    }
}
export function drawStandFront(ctx, cx, baseCy, state) {
    if (!state.standActive || !state.standClampType)
        return;
    const gripY = baseCy - state.standHeight - 48;
    ctx.save();
    if (['Filter funnel', 'Separatory Funnel', 'Dropping Funnel'].includes(state.standClampType)) {
        ctx.strokeStyle = '#8faab2';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(cx, gripY + 31, 35, 11, 0, 0, Math.PI);
        ctx.stroke();
    }
    else {
        ctx.strokeStyle = '#8faab2';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx + 24, gripY + 2);
        ctx.quadraticCurveTo(cx + 3, gripY + 16, cx - 14, gripY + 6);
        ctx.stroke();
    }
    if (state.standValveOpen && standCanDrain(state)) {
        const sample = standSlotFor(state, selectedApparatus(state)) === 'clamp'
            ? currentStandSample(state) : state.standClampSample;
        if (sample && sample.volume > 0) {
            ctx.strokeStyle = config.hexToRgbA(sample.color, .8);
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(cx, baseCy - state.standHeight + 113);
            ctx.lineTo(cx, baseCy - 82);
            ctx.stroke();
        }
    }
    ctx.restore();
}
export function drawApparatus(ctx, cx, cy, state) {
    const metal = state.theme === 'dark' ? '#a9bac8' : '#66798a';
    if (state.standActive) {
        ctx.save();
        const rodX = cx + 146;
        const baseY = cy + 111;
        const bossY = cy - state.standHeight - 48;
        ctx.fillStyle = 'rgba(24,47,54,.19)';
        ctx.filter = 'blur(7px)';
        ctx.beginPath();
        ctx.ellipse(cx + 50, baseY + 12, 165, 13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.filter = 'none';
        const base = ctx.createLinearGradient(cx - 105, baseY, cx + 205, baseY);
        base.addColorStop(0, '#3e5865');
        base.addColorStop(.25, '#c2d2d7');
        base.addColorStop(.58, '#6b8590');
        base.addColorStop(1, '#354e5c');
        ctx.fillStyle = base;
        ctx.strokeStyle = '#415a65';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(cx - 105, baseY - 5, 310, 19, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.55)';
        ctx.fillRect(cx - 91, baseY - 2, 275, 2);
        const steel = ctx.createLinearGradient(rodX - 5, 0, rodX + 5, 0);
        steel.addColorStop(0, '#405b68');
        steel.addColorStop(.35, '#edf5f4');
        steel.addColorStop(.7, '#839ca5');
        steel.addColorStop(1, '#304b59');
        ctx.fillStyle = steel;
        ctx.strokeStyle = '#536d78';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(rodX - 5, cy - 334, 10, 337, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#b3c5ca';
        ctx.beginPath();
        ctx.ellipse(rodX, cy - 334, 5, 3, 0, 0, Math.PI * 2);
        ctx.fill();
        if (state.standClampType) {
            const collar = ctx.createLinearGradient(rodX - 17, bossY - 12, rodX + 19, bossY + 12);
            collar.addColorStop(0, '#405965');
            collar.addColorStop(.5, '#d9e5e7');
            collar.addColorStop(1, '#4b6570');
            ctx.fillStyle = collar;
            ctx.strokeStyle = '#405965';
            ctx.beginPath();
            ctx.roundRect(rodX - 16, bossY - 12, 31, 24, 5);
            ctx.fill();
            ctx.stroke();
            ctx.strokeStyle = '#58717c';
            ctx.lineWidth = 6;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(rodX - 14, bossY);
            ctx.lineTo(cx + 24, bossY);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(255,255,255,.7)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(rodX - 14, bossY - 2);
            ctx.lineTo(cx + 26, bossY - 2);
            ctx.stroke();
            ctx.fillStyle = '#526b76';
            ctx.beginPath();
            ctx.arc(rodX + 17, bossY, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#e1e9e9';
            ctx.beginPath();
            ctx.arc(rodX + 17, bossY, 2.2, 0, Math.PI * 2);
            ctx.fill();
            if (['Filter funnel', 'Separatory Funnel', 'Dropping Funnel'].includes(state.standClampType)) {
                ctx.strokeStyle = '#657e88';
                ctx.lineWidth = 5;
                ctx.beginPath();
                ctx.ellipse(cx, bossY + 31, 35, 11, 0, 0, Math.PI * 2);
                ctx.stroke();
            }
            else {
                ctx.strokeStyle = '#657e88';
                ctx.lineWidth = 5;
                ctx.beginPath();
                ctx.moveTo(cx + 24, bossY);
                ctx.quadraticCurveTo(cx + 8, bossY - 10, cx - 12, bossY - 6);
                ctx.stroke();
            }
        }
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
//# sourceMappingURL=apparatus.js.map