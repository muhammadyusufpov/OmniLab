import * as config from '../configuration/config.js';
import { liquidSurfaceDisplacement, surfaceHalfWidth } from './liquidMotion.js';
import { paintLiquidAppearance } from './liquidAppearance.js';
import { graduationY, scale } from './volumeScale.js';
import { drawApparatus } from '../apparatus/apparatus.js';
import { canConnect } from '../apparatus/compatibility.js';
import { drawGlassware } from './glassware.js';
import { getHeatingSample } from '../physics/waterHeating.js';

// Graduations share the vessel's local coordinates, so they follow dragging.
function drawGraduations(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    theme: string,
    capacity: number,
    step: number,
    labelStep: number,
    topY: number,
    bottomY: number,
    leftX: number,
    roundedBottomRadius = 0
): void {
    ctx.save();
    ctx.strokeStyle = theme === 'dark' ? 'rgba(224,238,246,.85)' : 'rgba(53,85,105,.8)';
    ctx.fillStyle = theme === 'dark' ? 'rgba(232,242,248,.95)' : 'rgba(43,69,83,.92)';
    ctx.lineWidth = 1;
    ctx.font = '10px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let volume = step; volume <= capacity; volume += step) {
        const y = cy + graduationY(volume, capacity, topY, bottomY, roundedBottomRadius);
        const labeled = volume % labelStep === 0;
        ctx.beginPath();
        ctx.moveTo(cx + leftX, y);
        ctx.lineTo(cx + leftX + (labeled ? 15 : 8), y);
        ctx.stroke();
        if (labeled) ctx.fillText(String(volume), cx + leftX + 18, y);
    }
    ctx.restore();
}

function drawPrecipitate(
    cx: number,
    liquidTopY: number,
    liquidBottomY: number,
    startX: number,
    endX: number,
    color: string,
    progress: number
): void {
    if (!config.ctx) return;

    const width = Math.max(20, endX - startX - 18);
    const height = Math.max(16, liquidBottomY - liquidTopY - 8);
    config.ctx.save();
    config.ctx.shadowColor = config.hexToRgbA(color, 0.3);
    config.ctx.shadowBlur = 2;

    for (let index = 0; index < Math.ceil(42 * Math.max(0.1, progress)); index++) {
        const x = startX + 9 + ((index * 37) % width);
        const depth = ((index * 29) % height) / height;
        const suspendedY = liquidTopY + 8 + depth * height * 0.75;
        const settledY = liquidBottomY - 6 - depth * height * 0.82;
        const y = suspendedY + (settledY - suspendedY) * progress;
        const radiusX = 2.2 + (index % 4) * 0.65;
        const radiusY = 1.4 + (index % 3) * 0.45;

        config.ctx.fillStyle = config.hexToRgbA(
            color,
            0.58 + (index % 3) * 0.1
        );
        config.ctx.strokeStyle = color === '#f5f3ea'
            ? 'rgba(70, 83, 96, 0.28)'
            : config.hexToRgbA(color, 0.82);
        config.ctx.lineWidth = 0.8;
        config.ctx.beginPath();
        config.ctx.ellipse(x, y, radiusX, radiusY, 0, 0, Math.PI * 2);
        config.ctx.fill();
        config.ctx.stroke();
    }

    const sedimentHeight = Math.min(13, Math.max(6, height * 0.12)) * progress;
    const sedimentGradient = config.ctx.createLinearGradient(
        cx,
        liquidBottomY - sedimentHeight,
        cx,
        liquidBottomY
    );
    sedimentGradient.addColorStop(0, config.hexToRgbA(color, 0.15));
    sedimentGradient.addColorStop(1, config.hexToRgbA(color, 0.78));
    config.ctx.fillStyle = sedimentGradient;
    config.ctx.fillRect(
        startX,
        liquidBottomY - sedimentHeight,
        endX - startX,
        sedimentHeight
    );
    config.ctx.restore();
}

function drawFumes(cx: number, rimY: number, state: config.LabState, now: number): void {
    if (!config.ctx || !state.fumeColor || now < state.fumeStartedAtMs || now >= state.fumeEndsAtMs) return;
    const duration = state.fumeEndsAtMs - state.fumeStartedAtMs;
    const progress = (now - state.fumeStartedAtMs) / duration;
    const fade = Math.min(1, progress * 8, (1 - progress) * 8);
    config.ctx.save();
    for (let index = 0; index < 9; index++) {
        const drift = (progress * 52 + index * 13) % 60;
        const x = cx + Math.sin(index * 2.7 + now / 1700) * (10 + drift * 0.55);
        const y = rimY - 12 - drift;
        const radius = 9 + drift * 0.25;
        config.ctx.fillStyle = config.hexToRgbA(state.fumeColor, fade * (0.08 + (index % 3) * 0.035));
        config.ctx.beginPath();
        config.ctx.arc(x, y, radius, 0, Math.PI * 2);
        config.ctx.fill();
    }
    config.ctx.restore();
}

let currentRenderColor: string | null = null;
let thermalBlastTimer: ReturnType<typeof setInterval> | null = null;
let burnerLift = 0;
let lastDrawAt = 0;

export function cancelReactionEffects(): void {
    if (thermalBlastTimer !== null) {
        clearInterval(thermalBlastTimer);
        thermalBlastTimer = null;
    }
    currentRenderColor = null;
}

export function drawVesselAndFluid(): void {
    if (!config.canvas || !config.ctx) return;

    config.ctx.clearRect(0, 0, config.canvas.width, config.canvas.height);
    
    const state = config.getLabState();
    if (!state.apparatusSelected) return;
    const cx = config.vesselCenterX();
    let cy = config.canvas.height / 2 + 50 + state.vesselOffsetY;
    if (state.glasswareType) {
        if (state.burnerActive && canConnect('heat_zone', state.glasswareType)) {
            const glassScale = Math.min(1.35, Math.max(.8, config.ctx.canvas.width / 660));
            const bottom = state.glasswareType === 'Evaporating Dish' ? 84 : state.glasswareType === 'Crucible' ? 91 : 99;
            const supportY = cy + bottom * glassScale + 5;
            const ctx = config.ctx;
            ctx.save();
            ctx.strokeStyle = state.theme === 'dark' ? '#9aabb4' : '#667b86';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(cx - 76, supportY);
            ctx.lineTo(cx + 76, supportY);
            ctx.moveTo(cx - 62, supportY);
            ctx.lineTo(cx - 81, supportY + 92);
            ctx.moveTo(cx + 62, supportY);
            ctx.lineTo(cx + 81, supportY + 92);
            ctx.stroke();
            const flame = ctx.createLinearGradient(cx, supportY + 38, cx, supportY + 5);
            flame.addColorStop(0, '#207bc9');
            flame.addColorStop(.48, '#e6b340');
            flame.addColorStop(1, 'rgba(255,209,75,0)');
            ctx.fillStyle = flame;
            ctx.beginPath();
            ctx.moveTo(cx - 11, supportY + 38);
            ctx.quadraticCurveTo(cx - 18, supportY + 22, cx, supportY + 5);
            ctx.quadraticCurveTo(cx + 18, supportY + 22, cx + 11, supportY + 38);
            ctx.fill();
            ctx.fillStyle = '#667b86';
            ctx.fillRect(cx - 10, supportY + 38, 20, 42);
            ctx.fillStyle = '#405664';
            ctx.fillRect(cx - 36, supportY + 79, 72, 10);
            ctx.restore();
        }
        if (state.clampActive && canConnect('clamp_slot', state.glasswareType))
            drawApparatus(config.ctx, cx, cy, state);
        drawGlassware(config.ctx, cx, cy, state);
        drawFumes(cx, cy - 90, state, performance.now());
        return;
    }

    const updatedState = config.getLabState();
    const now = performance.now();
    const elapsed = lastDrawAt ? Math.min((now - lastDrawAt) / 1000, 0.05) : 0;
    lastDrawAt = now;
    const targetLift = updatedState.burnerActive ? 40 : 0;
    burnerLift += (targetLift - burnerLift) * (1 - Math.exp(-elapsed / 0.35));
    let targetColor = updatedState.liquidColor;
    
    // Heating is a setup choice, not a chemical observation. Keep the selected liquid color.

    // An empty or first-filled vessel has nothing to blend with.
    if (!currentRenderColor || updatedState.selectedChemicals.length <= 1) {
        currentRenderColor = targetColor;
    }

    let match1 = config.hexToRgbA(currentRenderColor, 1).match(/\d+/g);
    let match2 = config.hexToRgbA(targetColor, 1).match(/\d+/g);

    let c1 = match1 ? match1.map(Number) : [255, 255, 255];
    let c2 = match2 ? match2.map(Number) : [255, 255, 255];
    
    let r = Math.round(c1[0] + (c2[0] - c1[0]) * 0.18);
    let g = Math.round(c1[1] + (c2[1] - c1[1]) * 0.18);
    let b = Math.round(c1[2] + (c2[2] - c1[2]) * 0.18);
    
    // Keep a hex color so the translucent glass shading uses the real liquid color.
    currentRenderColor = `#${[r, g, b].map(channel => channel.toString(16).padStart(2, '0')).join('')}`;

    const heatingSample = getHeatingSample(updatedState);
    if (updatedState.streamActive && Number.isFinite(updatedState.streamX)) {
        config.ctx.save();
        config.ctx.beginPath();
        const streamGradient = config.ctx.createLinearGradient(updatedState.streamX - 4, 0, updatedState.streamX + 4, 0);
        streamGradient.addColorStop(0, config.hexToRgbA(updatedState.streamColor, 0.55));
        streamGradient.addColorStop(0.5, updatedState.streamColor);
        streamGradient.addColorStop(1, config.hexToRgbA(updatedState.streamColor, 0.8));
        config.ctx.strokeStyle = streamGradient;
        config.ctx.lineWidth = 5;
        config.ctx.lineCap = 'round';
        let baseLevel = updatedState.currentVessel === 'tube' || updatedState.currentVessel === 'cylinder' ? cy + 104 : cy + 106;
        baseLevel -= burnerLift;
        let liquidTopY = baseLevel - updatedState.currentLiquidVol * (heatingSample ? 1 - updatedState.waterVaporizedFraction : 1);
        const streamStartX = Math.max(12, Math.min(config.canvas.width - 12, updatedState.streamX));
        const impactX = cx + Math.sin(updatedState.waveTime * 2) * 2;
        config.ctx.moveTo(streamStartX, 8);
        config.ctx.bezierCurveTo(streamStartX, liquidTopY * 0.35, impactX - 10, liquidTopY * 0.7, impactX, liquidTopY);
        config.ctx.stroke();
        config.ctx.restore();
    }

    cy -= burnerLift;
    if (updatedState.burnerActive) {
        // Keep the burner on the bench while the vessel eases onto its support.
        const burnerY = cy + burnerLift + 70;
        
        config.ctx.save();
        let wobble = Math.sin(updatedState.waveTime * 1.8) * 2.5;
        let flameHeight = 65 + Math.sin(updatedState.waveTime * 3.6) * 4 + Math.random() * 4;
    
        config.ctx.globalCompositeOperation = 'screen';
    
        config.ctx.beginPath();
        config.ctx.moveTo(cx - 16, burnerY);
        config.ctx.bezierCurveTo(cx - 22, burnerY - 15, cx + wobble - 25, burnerY - flameHeight + 20, cx + wobble, burnerY - flameHeight);
        config.ctx.bezierCurveTo(cx + wobble + 25, burnerY - flameHeight + 20, cx + 22, burnerY - 15, cx + 16, burnerY);
        
        let outerGrad = config.ctx.createRadialGradient(cx + wobble/2, burnerY - flameHeight/2, 5, cx + wobble/2, burnerY - flameHeight/2, flameHeight/2);
        outerGrad.addColorStop(0, 'rgba(255, 90, 0, 0.8)');
        outerGrad.addColorStop(0.4, 'rgba(255, 130, 0, 0.4)');
        outerGrad.addColorStop(1, 'rgba(255, 60, 0, 0)');
        config.ctx.fillStyle = outerGrad;
        config.ctx.fill();
    
        config.ctx.beginPath();
        config.ctx.moveTo(cx - 11, burnerY);
        config.ctx.bezierCurveTo(cx - 14, burnerY - 10, cx + wobble - 15, burnerY - flameHeight + 25, cx + wobble, burnerY - flameHeight + 15);
        config.ctx.bezierCurveTo(cx + wobble + 15, burnerY - flameHeight + 25, cx + 11, burnerY - 10, cx + 11, burnerY);
        
        let midGrad = config.ctx.createLinearGradient(cx, burnerY, cx + wobble, burnerY - flameHeight);
        midGrad.addColorStop(0, 'rgba(255, 170, 0, 0.9)');
        midGrad.addColorStop(0.5, 'rgba(255, 220, 50, 0.7)');
        midGrad.addColorStop(1, 'rgba(255, 255, 150, 0)'); midGrad.addColorStop(1, 'rgba(255, 255, 150, 0)');
        config.ctx.fillStyle = midGrad;
        config.ctx.fill();
    
        config.ctx.beginPath();
        config.ctx.moveTo(cx - 7, burnerY);
        config.ctx.bezierCurveTo(cx - 9, burnerY - 5, cx + wobble - 8, burnerY - 30, cx + wobble * 0.4, burnerY - 38);
        config.ctx.bezierCurveTo(cx + wobble + 8, burnerY - 30, cx + 7, burnerY - 5, cx + 7, burnerY);
        
        let innerGrad = config.ctx.createLinearGradient(cx, burnerY, cx, burnerY - 38);
        innerGrad.addColorStop(0, 'rgba(0, 100, 255, 0.95)');
        innerGrad.addColorStop(0.5, 'rgba(0, 200, 255, 0.7)');
        innerGrad.addColorStop(1, 'rgba(150, 240, 255, 0)');
        config.ctx.fillStyle = innerGrad;
        config.ctx.fill();
    
        config.ctx.restore();
        
        config.ctx.save();
        config.ctx.shadowBlur = 6;
        config.ctx.shadowColor = 'rgba(0,0,0,0.15)';
        config.ctx.fillStyle = 'rgba(22,42,54,.22)';
        config.ctx.filter = 'blur(6px)';
        config.ctx.beginPath();
        config.ctx.ellipse(cx + 7, burnerY + 72, 53, 7, 0, 0, Math.PI * 2);
        config.ctx.fill();
        config.ctx.filter = 'none';
        
        let tubeGrad = config.ctx.createLinearGradient(cx - 10, 0, cx + 10, 0);
        tubeGrad.addColorStop(0, '#4a5568');
        tubeGrad.addColorStop(0.3, '#718096');
        tubeGrad.addColorStop(0.7, '#a0aec0');
        tubeGrad.addColorStop(1, '#2d3748');
        config.ctx.fillStyle = tubeGrad;
        config.ctx.fillRect(cx - 10, burnerY, 20, 60);
        config.ctx.strokeStyle = 'rgba(255,255,255,.62)';
        config.ctx.lineWidth = 2;
        config.ctx.beginPath();
        config.ctx.moveTo(cx - 6, burnerY + 5);
        config.ctx.lineTo(cx - 6, burnerY + 56);
        config.ctx.stroke();
        config.ctx.fillStyle = '#8195a2';
        config.ctx.beginPath();
        config.ctx.ellipse(cx, burnerY, 10, 3.5, 0, 0, Math.PI * 2);
        config.ctx.fill();
        config.ctx.strokeStyle = '#364e5d';
        config.ctx.stroke();
        
        config.ctx.fillStyle = updatedState.burnerActive ? '#22c55e' : '#ef4444';
        config.ctx.beginPath();
        config.ctx.arc(cx, burnerY + 48, 6, 0, Math.PI * 2);
        config.ctx.fill();
        config.ctx.strokeStyle = '#ffffff';
        config.ctx.lineWidth = 1.5;
        config.ctx.stroke();
        
        let baseGrad = config.ctx.createLinearGradient(cx - 35, 0, cx + 35, 0);
        baseGrad.addColorStop(0, '#1a202c');
        baseGrad.addColorStop(0.5, '#4a5568');
        baseGrad.addColorStop(1, '#1a202c');
        config.ctx.fillStyle = baseGrad;
        config.ctx.beginPath();
        config.ctx.roundRect(cx - 35, burnerY + 60, 70, 12, 5);
        config.ctx.fill();
        config.ctx.strokeStyle = 'rgba(204,226,236,.58)';
        config.ctx.lineWidth = 1.5;
        config.ctx.beginPath();
        config.ctx.moveTo(cx - 29, burnerY + 62);
        config.ctx.lineTo(cx + 29, burnerY + 62);
        config.ctx.stroke();
        
        config.ctx.strokeStyle = '#718096';
        config.ctx.lineWidth = 4;
        config.ctx.beginPath();
        config.ctx.moveTo(cx - 60, cy + 108);
        config.ctx.lineTo(cx + 60, cy + 108);
        config.ctx.stroke();
        
        config.ctx.restore();
    } else {
        config.ctx.save();
        config.ctx.beginPath();
        let shadowWidth = updatedState.currentVessel === 'flask' ? 120 : (updatedState.currentVessel === 'beaker' ? 100 : 45);
        config.ctx.ellipse(cx, cy + 110, shadowWidth, 10, 0, 0, Math.PI * 2);
        config.ctx.filter = 'blur(7px)';
        config.ctx.fillStyle = updatedState.theme === 'dark' ? 'rgba(0, 0, 0, 0.38)' : 'rgba(35, 68, 73, 0.2)';
        config.ctx.fill();
        config.ctx.restore();
    }

    const measuredSource = (window as Window & {omnilabMeasuredSource?: {type: string; volume_ml: number; capacity_ml: number} | null}).omnilabMeasuredSource;
    const measuredCylinderMl = updatedState.currentVessel === 'cylinder' && measuredSource?.type === 'Graduated Cylinder'
        ? Math.max(0, Math.min(100, measuredSource.volume_ml)) : null;
    if (measuredCylinderMl !== null ? measuredCylinderMl > 0 : updatedState.currentLiquidVol > 0) {
        config.ctx.save();
        config.ctx.beginPath();
        
        let startX = cx;
        let endX = cx;

        if (updatedState.currentVessel === 'beaker') {
            startX = cx - 86;
            endX = cx + 86;
            config.ctx.moveTo(cx - 86, cy - 70);
            config.ctx.lineTo(cx - 86, cy + 95);
            config.ctx.arcTo(cx - 86, cy + 108, cx - 72, cy + 108, 12);
            config.ctx.lineTo(cx + 72, cy + 108);
            config.ctx.arcTo(cx + 86, cy + 108, cx + 86, cy + 95, 12);
            config.ctx.lineTo(cx + 86, cy - 70);
        } else if (updatedState.currentVessel === 'tube') {
            startX = cx - 33;
            endX = cx + 33;
            config.ctx.moveTo(cx - 33, cy - 90);
            config.ctx.lineTo(cx - 33, cy + 75);
            config.ctx.arc(cx, cy + 75, 33, Math.PI, 0, true);
            config.ctx.lineTo(cx + 33, cy - 90);
        } else if (updatedState.currentVessel === 'cylinder') {
            startX = cx - 33;
            endX = cx + 33;
            config.ctx.rect(cx - 33, cy - 90, 66, 194);
        } else if (updatedState.currentVessel === 'flask') {
            startX = cx - 106;
            endX = cx + 106;
            config.ctx.moveTo(cx - 23, cy - 90);
            config.ctx.lineTo(cx - 23, cy - 30);
            config.ctx.lineTo(cx - 106, cy + 100);
            config.ctx.arcTo(cx - 110, cy + 108, cx - 95, cy + 108, 12);
            config.ctx.lineTo(cx + 95, cy + 108);
            config.ctx.arcTo(cx + 110, cy + 108, cx + 106, cy + 100, 12);
            config.ctx.lineTo(cx + 23, cy - 30);
            config.ctx.lineTo(cx + 23, cy - 90);
        }
        config.ctx.closePath();
        config.ctx.clip();

        let liquidGrad = config.ctx.createLinearGradient(cx - 110, 0, cx + 110, 0);
        liquidGrad.addColorStop(0, config.hexToRgbA(currentRenderColor, 0.37));
        liquidGrad.addColorStop(0.16, config.hexToRgbA(currentRenderColor, 0.56));
        liquidGrad.addColorStop(0.55, config.hexToRgbA(currentRenderColor, 0.43));
        liquidGrad.addColorStop(0.86, config.hexToRgbA(currentRenderColor, 0.53));
        liquidGrad.addColorStop(1, config.hexToRgbA(currentRenderColor, 0.34));
        
        config.ctx.fillStyle = liquidGrad;
        config.ctx.beginPath();
        let baseLevel = updatedState.currentVessel === 'tube' || updatedState.currentVessel === 'cylinder' ? cy + 104 : cy + 106;
        
        const measuredScale = !updatedState.glasswareType && (updatedState.currentVessel === 'tube' || updatedState.currentVessel === 'beaker')
            ? scale[updatedState.currentVessel] : null;
        let liquidTopY = measuredCylinderMl !== null
            ? cy + graduationY(measuredCylinderMl, 100, -72, 94)
            : measuredScale && updatedState.measuredVolumeMl !== null
                ? cy + measuredScale.baseY - updatedState.currentLiquidVol * (heatingSample ? 1 - updatedState.waterVaporizedFraction : 1)
            : baseLevel - updatedState.currentLiquidVol * (heatingSample ? 1 - updatedState.waterVaporizedFraction : 1);
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        let amplitude = updatedState.streamActive && !reducedMotion ? 5.5 : 0;
        const surfaceWidth = surfaceHalfWidth(updatedState.currentVessel, liquidTopY, cy);
        
        config.ctx.moveTo(startX - 10, liquidTopY);
        
        for (let x = startX - 10; x <= endX + 10; x++) {
            let waveY = liquidTopY
                + Math.sin(x * 0.05 + updatedState.waveTime * 1.3) * amplitude
                + (reducedMotion ? 0 : liquidSurfaceDisplacement(updatedState, x, cx, surfaceWidth, updatedState.waveTime));
            config.ctx.lineTo(x, waveY);
        }
        
        if (updatedState.currentVessel === 'beaker') {
            config.ctx.lineTo(cx + 100, cy + 130);
            config.ctx.lineTo(cx - 100, cy + 130);
        } else if (updatedState.currentVessel === 'tube' || updatedState.currentVessel === 'cylinder') {
            config.ctx.lineTo(cx + 50, cy + 130);
            config.ctx.lineTo(cx - 50, cy + 130);
        } else if (updatedState.currentVessel === 'flask') {
            config.ctx.lineTo(cx + 130, cy + 130);
            config.ctx.lineTo(cx - 130, cy + 130);
        }
        
        config.ctx.closePath();
        config.ctx.fill();

        config.ctx.save();
        config.ctx.clip();
        paintLiquidAppearance(config.ctx, {
            centerX: cx,
            top: liquidTopY,
            bottom: cy + 108,
            surfaceHalfWidth: surfaceWidth,
            bodyHalfWidth: (endX - startX) / 2,
            color: currentRenderColor,
        });
        config.ctx.restore();

        if (updatedState.streamActive) {
            const rippleWidth = updatedState.currentVessel === 'tube' || updatedState.currentVessel === 'cylinder' ? 16 : 28;
            config.ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
            config.ctx.lineWidth = 1.5;
            for (let ripple = 0; ripple < 2; ripple++) {
                const spread = rippleWidth * (0.5 + ripple * 0.45);
                config.ctx.beginPath();
                config.ctx.ellipse(cx, liquidTopY + 1 + ripple * 2, spread, 2.5, 0, 0, Math.PI);
                config.ctx.stroke();
            }
        }

        if (updatedState.precipitateColor && updatedState.filterProgress === 0) {
            // Speed up the visual settling cue. The observation text carries the
            // bounded classroom duration; this drawing is not a timed experiment.
            const settlingProgress = updatedState.precipitateStartedAtMs > 0
                ? Math.min(1, (performance.now() - updatedState.precipitateStartedAtMs) / 6000)
                : 1;
            drawPrecipitate(
                cx,
                liquidTopY,
                baseLevel,
                startX,
                endX,
                updatedState.precipitateColor,
                settlingProgress
            );
        }

        if (heatingSample && !reducedMotion && updatedState.waterBoilIntensity > .04) {
            const intensity = updatedState.waterBoilIntensity;
            const count = Math.ceil(5 + 22 * intensity);
            config.ctx.strokeStyle = `rgba(255,255,255,${.3 + .4 * intensity})`;
            config.ctx.lineWidth = 1.3;
            for (let bubble = 0; bubble < count; bubble++) {
                const phase = updatedState.waveTime * (1.6 + bubble % 4 * .28) + bubble * 1.93;
                const x = cx + Math.sin(bubble * 12.78) * (updatedState.currentVessel === 'beaker' ? 72 : 78);
                const y = baseLevel - 8 - ((phase * 23) % Math.max(1, baseLevel - liquidTopY));
                const radius = 1.7 + (bubble % 4) * .8 * intensity;
                config.ctx.beginPath(); config.ctx.arc(x, y, radius, 0, Math.PI * 2); config.ctx.stroke();
            }
        }
        config.ctx.restore();
        if (heatingSample && !reducedMotion && updatedState.waterBoilIntensity > 0.3) {
            const steam = Math.min(1, (updatedState.waterBoilIntensity - 0.3) / 0.7);
            config.ctx.save();
            config.ctx.strokeStyle = updatedState.theme === 'dark'
                ? `rgba(220,238,247,${0.18 * steam})`
                : `rgba(115,145,157,${0.16 * steam})`;
            config.ctx.lineWidth = 3;
            for (let plume = -1; plume <= 1; plume++) {
                const drift = Math.sin(updatedState.waveTime * 1.4 + plume) * 7;
                const mouthY = cy - (updatedState.currentVessel === 'flask' ? 91 : 80);
                config.ctx.beginPath();
                config.ctx.moveTo(cx + plume * 13, mouthY);
                config.ctx.bezierCurveTo(cx + plume * 13 + drift, mouthY - 18,
                    cx + plume * 13 - drift, mouthY - 32, cx + plume * 13 + drift, mouthY - 48);
                config.ctx.stroke();
            }
            config.ctx.restore();
        }
        if (heatingSample && updatedState.waterTemperatureC > 26) {
            config.ctx.save();
            config.ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
            config.ctx.fillStyle = updatedState.theme === 'dark' ? '#d7eee4' : '#345448';
            const reachedLimit = heatingSample.isSolution
                && updatedState.waterVaporizedFraction >= heatingSample.maxEvaporation;
            const progress = reachedLimit ? 'model limit at 20% water loss'
                : `${Math.round(updatedState.waterVaporizedFraction * 100)}% water lost`;
            config.ctx.fillText(`${heatingSample.label} · ${updatedState.waterTemperatureC.toFixed(1)} °C · ${progress}`, cx - 125, cy + 145);
            config.ctx.restore();
        }
    }

    if (updatedState.solidSampleColor && updatedState.currentLiquidVol === 0) {
        const powder = updatedState.solidSampleColor === '#f5f3ea';
        const spread = updatedState.currentVessel === 'tube' || updatedState.currentVessel === 'cylinder' ? 23 : 48;
        const bottom = updatedState.currentVessel === 'tube' ? cy + 81 : cy + 100;
        config.ctx.save();
        config.ctx.fillStyle = updatedState.solidSampleColor;
        config.ctx.strokeStyle = powder ? 'rgba(69, 82, 78, 0.38)' : 'rgba(111, 70, 17, 0.55)';
        config.ctx.lineWidth = 1;
        for (let index = 0; index < (powder ? 23 : 9); index++) {
            const x = cx + ((index * 37) % (spread * 2)) - spread;
            const y = bottom - 3 - ((index * 11) % (powder ? 12 : 16));
            const radius = powder ? 2.7 + (index % 3) * 0.6 : 5 + (index % 3);
            config.ctx.beginPath();
            config.ctx.ellipse(x, y, radius, radius * 0.68, (index % 4) * 0.3, 0, Math.PI * 2);
            config.ctx.fill();
            config.ctx.stroke();
        }
        config.ctx.restore();
    }

    let glassGrad = config.ctx.createLinearGradient(cx - 120, 0, cx + 120, 0);
    if (updatedState.theme === 'dark') {
        glassGrad.addColorStop(0, 'rgba(255, 255, 255, 0.35)');
        glassGrad.addColorStop(0.1, 'rgba(255, 255, 255, 0.12)');
        glassGrad.addColorStop(0.4, 'rgba(255, 255, 255, 0.01)');
        glassGrad.addColorStop(0.9, 'rgba(255, 255, 255, 0.12)');
        glassGrad.addColorStop(1, 'rgba(255, 255, 255, 0.35)');
        config.ctx.strokeStyle = 'rgba(210, 225, 240, 0.5)';
    } else {
        glassGrad.addColorStop(0, 'rgba(101, 160, 187, 0.51)');
        glassGrad.addColorStop(0.09, 'rgba(229, 249, 255, 0.76)');
        glassGrad.addColorStop(0.32, 'rgba(228, 246, 253, 0.12)');
        glassGrad.addColorStop(0.72, 'rgba(255, 255, 255, 0.04)');
        glassGrad.addColorStop(0.92, 'rgba(184, 223, 238, 0.51)');
        glassGrad.addColorStop(1, 'rgba(94, 151, 177, 0.56)');
        config.ctx.strokeStyle = 'rgba(67, 113, 134, 0.7)';
    }

    config.ctx.fillStyle = glassGrad;
    config.ctx.lineWidth = 3.5;
    config.ctx.lineCap = 'round';
    config.ctx.lineJoin = 'round';

    config.ctx.beginPath();
    if (updatedState.currentVessel === 'beaker') {
        config.ctx.moveTo(cx - 88, cy - 80);
        config.ctx.lineTo(cx - 88, cy + 96);
        config.ctx.arcTo(cx - 88, cy + 108, cx - 72, cy + 108, 14);
        config.ctx.lineTo(cx + 72, cy + 108);
        config.ctx.arcTo(cx + 88, cy + 108, cx + 88, cy + 96, 14);
        config.ctx.lineTo(cx + 88, cy - 80);
        config.ctx.stroke();
        config.ctx.fill();

        // Plain oval rim without a pouring lip.
        config.ctx.beginPath();
        config.ctx.ellipse(cx, cy - 80, 88, 8, 0, 0, Math.PI * 2);
        config.ctx.stroke();
        // The raised glass foot sits outside the liquid clip.
        config.ctx.beginPath();
        config.ctx.ellipse(cx, cy + 105, 76, 6, 0, 0, Math.PI);
        config.ctx.stroke();
        config.ctx.strokeStyle = 'rgba(255,255,255,.6)';
        config.ctx.beginPath();
        config.ctx.moveTo(cx - 65, cy + 102);
        config.ctx.quadraticCurveTo(cx, cy + 111, cx + 65, cy + 102);
        config.ctx.stroke();
        if (!updatedState.glasswareType && (!updatedState.selectedChemicals.length || updatedState.measuredVolumeMl !== null))
            drawGraduations(config.ctx, cx, cy, updatedState.theme, 100, 10, 20, -55, 96, -84);
    } else if (updatedState.currentVessel === 'tube') {
        config.ctx.moveTo(cx - 35, cy - 100);
        config.ctx.lineTo(cx - 35, cy + 73);
        config.ctx.arc(cx, cy + 73, 35, Math.PI, 0, true);
        config.ctx.lineTo(cx + 35, cy - 100);
        config.ctx.stroke();
        config.ctx.fill();

        config.ctx.beginPath();
        config.ctx.ellipse(cx, cy - 100, 35, 7, 0, 0, Math.PI * 2);
        config.ctx.stroke();
        config.ctx.beginPath();
        config.ctx.ellipse(cx, cy - 101, 40, 8, 0, 0, Math.PI * 2);
        config.ctx.stroke();
        config.ctx.strokeStyle = 'rgba(255,255,255,.7)';
        config.ctx.beginPath();
        config.ctx.ellipse(cx, cy - 104, 38, 5, 0, Math.PI, Math.PI * 2);
        config.ctx.stroke();
        if (!updatedState.glasswareType && (!updatedState.selectedChemicals.length || updatedState.measuredVolumeMl !== null))
            drawGraduations(config.ctx, cx, cy, updatedState.theme, 25, 1, 5, -70, 73, -32, 35);
    } else if (updatedState.currentVessel === 'cylinder') {
        config.ctx.moveTo(cx - 36, cy - 100);
        config.ctx.lineTo(cx - 36, cy + 104);
        config.ctx.lineTo(cx + 36, cy + 104);
        config.ctx.lineTo(cx + 36, cy - 100);
        config.ctx.stroke();
        config.ctx.fill();
        config.ctx.beginPath();
        config.ctx.ellipse(cx, cy - 100, 36, 7, 0, 0, Math.PI * 2);
        config.ctx.stroke();
        config.ctx.beginPath();
        config.ctx.moveTo(cx - 28, cy + 105);
        config.ctx.lineTo(cx - 28, cy + 109);
        config.ctx.lineTo(cx - 53, cy + 112);
        config.ctx.quadraticCurveTo(cx - 57, cy + 113, cx - 57, cy + 119);
        config.ctx.lineTo(cx + 57, cy + 119);
        config.ctx.quadraticCurveTo(cx + 57, cy + 113, cx + 53, cy + 112);
        config.ctx.lineTo(cx + 28, cy + 109);
        config.ctx.lineTo(cx + 28, cy + 105);
        config.ctx.closePath();
        config.ctx.fill();
        config.ctx.stroke();
        config.ctx.strokeStyle = 'rgba(255,255,255,.58)';
        config.ctx.beginPath();
        config.ctx.moveTo(cx - 49, cy + 114);
        config.ctx.lineTo(cx + 49, cy + 114);
        config.ctx.stroke();
        // The measured cylinder workflow uses a 100 mL source.
        drawGraduations(config.ctx, cx, cy, updatedState.theme, 100, 5, 20, -72, 94, -34);
    } else if (updatedState.currentVessel === 'flask') {
        const flaskGlass = config.ctx.createLinearGradient(cx - 112, 0, cx + 112, 0);
        flaskGlass.addColorStop(0, 'rgba(131,181,203,0.62)');
        flaskGlass.addColorStop(0.07, 'rgba(232,249,255,0.63)');
        flaskGlass.addColorStop(0.24, 'rgba(229,244,251,0.22)');
        flaskGlass.addColorStop(0.56, 'rgba(225,241,249,0.12)');
        flaskGlass.addColorStop(0.85, 'rgba(234,249,255,0.24)');
        flaskGlass.addColorStop(1, 'rgba(122,174,198,0.53)');
        config.ctx.fillStyle = flaskGlass;
        config.ctx.strokeStyle = updatedState.theme === 'dark'
            ? 'rgba(212,236,248,0.85)' : 'rgba(103,145,166,0.82)';
        config.ctx.lineWidth = 2.5;
        config.ctx.moveTo(cx - 25, cy - 100);
        config.ctx.lineTo(cx - 25, cy - 34);
        config.ctx.quadraticCurveTo(cx - 25, cy - 25, cx - 29, cy - 15);
        config.ctx.lineTo(cx - 107, cy + 91);
        config.ctx.quadraticCurveTo(cx - 121, cy + 110, cx - 91, cy + 108);
        config.ctx.quadraticCurveTo(cx, cy + 113, cx + 91, cy + 108);
        config.ctx.quadraticCurveTo(cx + 121, cy + 110, cx + 107, cy + 91);
        config.ctx.lineTo(cx + 29, cy - 15);
        config.ctx.quadraticCurveTo(cx + 25, cy - 25, cx + 25, cy - 34);
        config.ctx.lineTo(cx + 25, cy - 100);
        config.ctx.closePath();
        config.ctx.fill();
        config.ctx.stroke();

        config.ctx.save();
        config.ctx.clip();
        const reflection = config.ctx.createLinearGradient(cx - 88, 0, cx - 22, 0);
        reflection.addColorStop(0, 'rgba(255,255,255,0)');
        reflection.addColorStop(0.6, 'rgba(255,255,255,0.52)');
        reflection.addColorStop(1, 'rgba(255,255,255,0.03)');
        config.ctx.fillStyle = reflection;
        config.ctx.beginPath();
        config.ctx.moveTo(cx - 18, cy - 92);
        config.ctx.lineTo(cx - 17, cy - 37);
        config.ctx.quadraticCurveTo(cx - 17, cy - 17, cx - 24, cy - 2);
        config.ctx.lineTo(cx - 87, cy + 96);
        config.ctx.quadraticCurveTo(cx - 69, cy + 101, cx - 48, cy + 101);
        config.ctx.lineTo(cx - 8, cy - 3);
        config.ctx.quadraticCurveTo(cx - 11, cy - 25, cx - 11, cy - 40);
        config.ctx.lineTo(cx - 11, cy - 92);
        config.ctx.closePath();
        config.ctx.fill();
        config.ctx.restore();

        config.ctx.strokeStyle = 'rgba(255,255,255,0.62)';
        config.ctx.lineWidth = 3;
        config.ctx.beginPath();
        config.ctx.moveTo(cx - 18, cy - 84);
        config.ctx.lineTo(cx - 18, cy - 34);
        config.ctx.quadraticCurveTo(cx - 18, cy - 20, cx - 25, cy - 7);
        config.ctx.lineTo(cx - 96, cy + 91);
        config.ctx.stroke();
        config.ctx.strokeStyle = 'rgba(91,150,179,0.4)';
        config.ctx.lineWidth = 2;
        config.ctx.beginPath();
        config.ctx.ellipse(cx, cy + 105, 101, 7, 0, 0, Math.PI);
        config.ctx.stroke();

        config.ctx.fillStyle = 'rgba(213,238,248,0.52)';
        config.ctx.beginPath();
        config.ctx.ellipse(cx, cy - 100, 28, 6, 0, 0, Math.PI * 2);
        config.ctx.fill();
        config.ctx.strokeStyle = 'rgba(106,150,171,0.86)';
        config.ctx.lineWidth = 2.3;
        config.ctx.stroke();
        config.ctx.fillStyle = 'rgba(253,255,255,0.94)';
        config.ctx.beginPath();
        config.ctx.ellipse(cx, cy - 100, 21, 3.2, 0, 0, Math.PI * 2);
        config.ctx.fill();
        config.ctx.strokeStyle = 'rgba(115,165,187,0.5)';
        config.ctx.lineWidth = 1;
        config.ctx.stroke();
    }

    config.ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    config.ctx.beginPath();
    if (updatedState.currentVessel === 'beaker') {
        config.ctx.ellipse(cx - 74, cy + 10, 4, 70, 0.02, 0, Math.PI * 2);
    } else if (updatedState.currentVessel === 'tube' || updatedState.currentVessel === 'cylinder') {
        config.ctx.ellipse(cx - 25, cy - 10, 3, 60, 0.01, 0, Math.PI * 2);
    } else if (updatedState.currentVessel === 'flask') {
        config.ctx.ellipse(cx - 68, cy + 50, 5, 35, 0.45, 0, Math.PI * 2);
    }
    config.ctx.fill();
    // Glass thickness and light follow the placed vessel, including its motion.
    config.ctx.save();
    config.ctx.lineCap = 'round';
    config.ctx.lineWidth = 2;
    config.ctx.strokeStyle = 'rgba(255,255,255,.76)';
    const vessel = updatedState.currentVessel;
    const rim = vessel === 'beaker' ? { width: 82, y: -76, depth: 7 }
        : vessel === 'flask' ? { width: 20, y: -97, depth: 4 }
            : { width: 30, y: -97, depth: 5 };
    config.ctx.beginPath();
    config.ctx.ellipse(cx, cy + rim.y + 3, rim.width, rim.depth, 0, 0, Math.PI * 2);
    config.ctx.stroke();
    config.ctx.strokeStyle = 'rgba(65,125,150,.46)';
    config.ctx.beginPath();
    config.ctx.ellipse(cx, cy + rim.y + 5, rim.width + 3, rim.depth + 2, 0, 0, Math.PI);
    config.ctx.stroke();
    config.ctx.strokeStyle = 'rgba(255,255,255,.62)';
    config.ctx.beginPath();
    if (vessel === 'flask') {
        config.ctx.moveTo(cx - 20, cy - 68);
        config.ctx.lineTo(cx - 20, cy - 31);
        config.ctx.lineTo(cx - 98, cy + 97);
        config.ctx.quadraticCurveTo(cx - 97, cy + 101, cx - 83, cy + 101);
    } else {
        const x = vessel === 'beaker' ? 80 : 28;
        config.ctx.moveTo(cx - x, cy - 70);
        config.ctx.lineTo(cx - x, cy + 77);
        config.ctx.quadraticCurveTo(cx - x, cy + 98, cx - x + 12, cy + 99);
    }
    config.ctx.stroke();
    config.ctx.restore();
    drawApparatus(config.ctx, cx, cy, updatedState);
    drawFumes(cx, cy + rim.y, updatedState, now);
}

export function triggerThermalBlast(): void {
    cancelReactionEffects();
    let iteration = 0;
    thermalBlastTimer = setInterval(() => {
        if (!config.ctx || !config.canvas) return;
        config.ctx.fillStyle = iteration % 2 === 0 ? 'rgba(255, 61, 61, 0.85)' : 'rgba(255, 213, 0, 0.85)';
        config.ctx.beginPath();
        config.ctx.arc(config.canvas.width / 2, config.canvas.height / 2 + 80, 80 + (iteration * 16), 0, Math.PI * 2);
        config.ctx.fill();
        iteration++;
        if(iteration > 12) {
            if (thermalBlastTimer !== null) {
                clearInterval(thermalBlastTimer);
                thermalBlastTimer = null;
            }
            // The pair lookup does not calculate residue or a color change.
            // Keep the selected material's display color after the brief cue.
            drawVesselAndFluid();
        }
    }, 80);
}

export function renderChemicalVessel(app: any): void {
    const ctx = config.ctx;
    if (!ctx) return;
    const cx = app.x;
    const cy = app.y;
    const state = config.getLabState();

    ctx.save();
    
    let width = 120, height = 160;
    if (app.type === 'beaker') { width = 110; height = 140; }
    if (app.type === 'tube') { width = 40; height = 150; }

    if (state.currentLiquidVol > 0) {
        ctx.fillStyle = state.liquidColor || 'rgba(74, 222, 128, 0.6)';
        ctx.beginPath();
        if (app.type === 'flask') {
            ctx.moveTo(cx - width/2 + 10, cy + height/2 - 5);
            ctx.lineTo(cx + width/2 - 10, cy + height/2 - 5);
            ctx.lineTo(cx + width/3, cy + 10);
            ctx.lineTo(cx - width/3, cy + 10);
        } else if (app.type === 'beaker') {
            ctx.rect(cx - width/2 + 5, cy - height/4, width - 10, height/2 + 35);
        } else if (app.type === 'tube') {
            ctx.rect(cx - width/2 + 4, cy - height/4, width - 8, height/2 + 35);
        }
        ctx.fill();

        if (state.isBubbling) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
            for (let i = 0; i < 10; i++) {
                let bx = cx + (Math.random() - 0.5) * (width - 30);
                let by = cy + (Math.random() * 40);
                ctx.beginPath();
                ctx.arc(bx, by, Math.random() * 4 + 1, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }

    ctx.lineWidth = 4;
    ctx.strokeStyle = state.theme === 'dark' ? '#ffffff' : '#1e293b';
    ctx.beginPath();

    if (app.type === 'flask') {
        ctx.moveTo(cx - 20, cy - height/2);
        ctx.lineTo(cx + 20, cy - height/2);
        ctx.lineTo(cx + 20, cy - height/4);
        ctx.lineTo(cx + width/2, cy + height/2);
        ctx.lineTo(cx - width/2, cy + height/2);
        ctx.lineTo(cx - 20, cy - height/4);
        ctx.closePath();
    } else if (app.type === 'beaker') {
        ctx.moveTo(cx - width/2, cy - height/2);
        ctx.lineTo(cx - width/2, cy + height/2);
        ctx.lineTo(cx + width/2, cy + height/2);
        ctx.lineTo(cx + width/2, cy - height/2);
    } else if (app.type === 'tube') {
        ctx.moveTo(cx - width/2, cy - height/2);
        ctx.lineTo(cx - width/2, cy + height/2 - 10);
        ctx.arc(cx, cy + height/2 - 10, width/2, Math.PI, 0, true);
        ctx.lineTo(cx + width/2, cy - height/2);
    }

    ctx.stroke();
    ctx.restore();
}
