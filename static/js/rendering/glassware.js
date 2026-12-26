import { liquidSurfaceDisplacement } from './liquidMotion.js';
import { paintLiquidAppearance } from './liquidAppearance.js';
// Each outline is drawn in the lab canvas. The chemical fill comes from the
// same state as the existing vessels; this does not imply a new reaction model.
const outlines = {
    'Volumetric Flask': 'M-13 -105 L13 -105 L13 -32 Q48 -19 58 33 Q69 83 35 98 Q0 107 -35 98 Q-69 83 -58 33 Q-48 -19 -13 -32 Z',
    'Round Bottom Flask': 'M-13 -106 L13 -106 L13 -57 Q65 -37 65 35 Q65 99 0 99 Q-65 99 -65 35 Q-65 -37 -13 -57 Z',
    'Florence Flask': 'M-15 -105 L15 -105 L15 -51 Q65 -29 65 35 Q65 96 0 96 Q-65 96 -65 35 Q-65 -29 -15 -51 Z',
    'Separatory Funnel': 'M-20 -96 L20 -96 L20 -72 Q70 -60 68 -7 Q65 42 12 72 L7 105 L-7 105 L-12 72 Q-65 42 -68 -7 Q-70 -60 -20 -72 Z',
    'Dropping Funnel': 'M-30 -96 L30 -96 L30 -62 Q45 -41 39 23 Q35 54 11 65 L7 108 L-7 108 L-11 65 Q-35 54 -39 23 Q-45 -41 -30 -62 Z',
    'Reagent Bottle': 'M-27 -69 L27 -69 L27 -53 Q27 -48 34 -47 L53 -43 Q69 -38 69 -21 L69 78 Q69 96 51 96 L-51 96 Q-69 96 -69 78 L-69 -21 Q-69 -38 -53 -43 L-34 -47 Q-27 -48 -27 -53 Z',
    'Evaporating Dish': 'M-93 15 Q-80 82 0 84 Q80 82 93 15 Q50 30 0 30 Q-50 30 -93 15 Z',
    'Crucible': 'M-62 -3 L-48 77 Q-45 91 -31 91 L31 91 Q45 91 48 77 L62 -3 Z',
    'Mortar and Pestle': 'M-85 16 Q-72 80 -46 87 L46 87 Q72 80 85 16 Z',
    'Condenser': 'M-110 -19 L110 -19 Q119 -19 119 0 Q119 19 110 19 L-110 19 Q-119 19 -119 0 Q-119 -19 -110 -19 Z',
    'Distillation Flask': 'M-16 -104 L16 -104 L16 -49 L47 -35 L101 -35 L101 -22 L56 -22 Q70 0 66 39 Q60 99 0 99 Q-66 99 -66 39 Q-70 -22 -16 -49 Z',
    'Gas Collection Jar': 'M-57 -93 L57 -93 L57 86 Q57 98 44 98 L-44 98 Q-57 98 -57 86 Z',
    'Petri Dish': 'M-96 44 Q-96 81 0 81 Q96 81 96 44 L96 27 Q96 11 0 11 Q-96 11 -96 27 Z',
    'Sample Vial': 'M-29 -90 L29 -90 L29 -64 L38 -58 L38 84 Q38 96 25 96 L-25 96 Q-38 96 -38 84 L-38 -58 L-29 -64 Z',
    'Desiccator': 'M-80 -1 L80 -1 L80 76 Q80 91 66 91 L-66 91 Q-80 91 -80 76 Z',
    'Burette': 'M-12 -110 L12 -110 L12 88 L6 88 L6 110 L-6 110 L-6 88 L-12 88 Z',
    'Filter funnel': 'M-72 -90 L72 -90 L9 30 L9 110 L-9 110 L-9 30 Z',
};
export const liquidGlassware = new Set([
    'Volumetric Flask', 'Round Bottom Flask', 'Florence Flask',
    'Separatory Funnel', 'Dropping Funnel', 'Reagent Bottle',
    'Evaporating Dish', 'Distillation Flask', 'Petri Dish', 'Sample Vial', 'Burette', 'Filter funnel'
]);
export function drawGlassware(ctx, cx, cy, state, suspended = false) {
    const type = state.glasswareType || '';
    const measured = window.omnilabMeasuredSource;
    const shownSource = measured?.type === type ? measured : null;
    const physical = window.omnilabPhysicalView;
    const shownPhysical = physical?.type === type ? physical : null;
    const outline = outlines[type];
    if (!outline)
        return;
    ctx.save();
    ctx.translate(cx, cy);
    const scale = Math.min(1.35, Math.max(.8, ctx.canvas.width / 660));
    ctx.scale(scale, scale);
    // The contact shadow belongs to the object on the bench, not to its card art.
    const shallow = ['Evaporating Dish', 'Mortar and Pestle', 'Petri Dish'].includes(type);
    const shadowY = type === 'Condenser' ? 43 : shallow ? 89 : 106;
    const shadowWidth = type === 'Condenser' ? 132 : shallow ? 94 : type === 'Desiccator' ? 82 : 65;
    if (!suspended) {
        ctx.save();
        ctx.filter = 'blur(8px)';
        ctx.fillStyle = state.theme === 'dark' ? 'rgba(1,20,29,.34)' : 'rgba(35,68,73,.19)';
        ctx.beginPath();
        ctx.ellipse(7, shadowY, shadowWidth, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
    if (type === 'Condenser')
        ctx.rotate(.19);
    const body = new Path2D(outline);
    const lids = window.omnilabLidOpen || {};
    ctx.shadowColor = 'rgba(36,83,105,.22)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetX = 7;
    ctx.shadowOffsetY = 10;
    const glass = ctx.createLinearGradient(-95, 0, 95, 0);
    glass.addColorStop(0, 'rgba(101,160,187,.38)');
    glass.addColorStop(.09, 'rgba(229,249,255,.62)');
    glass.addColorStop(.28, 'rgba(228,246,253,.12)');
    glass.addColorStop(.67, 'rgba(255,255,255,.04)');
    glass.addColorStop(.91, 'rgba(184,223,238,.39)');
    glass.addColorStop(1, 'rgba(94,151,177,.42)');
    if (['Evaporating Dish', 'Mortar and Pestle', 'Crucible'].includes(type)) {
        const porcelain = ctx.createLinearGradient(-90, -60, 95, 100);
        porcelain.addColorStop(0, '#f8faf7');
        porcelain.addColorStop(.45, '#e4ebe6');
        porcelain.addColorStop(.75, '#c8d4cd');
        porcelain.addColorStop(1, '#899d93');
        ctx.fillStyle = porcelain;
    }
    else
        ctx.fillStyle = glass;
    ctx.fill(body);
    ctx.shadowColor = 'transparent';
    if (shownPhysical) {
        const fraction = Math.min(1, Math.max(0, shownPhysical.fraction));
        ctx.save();
        ctx.clip(body);
        if (type === 'Evaporating Dish') {
            ctx.fillStyle = 'rgba(105, 190, 226, .72)';
            ctx.fillRect(-95, 85 - (1 - fraction) * 52, 190, 55);
        }
        else if (type === 'Crucible') {
            ctx.fillStyle = `rgba(180, 105, 70, ${.55 + fraction * .4})`;
            ctx.fillRect(-55, 49, 110, 44);
        }
        else if (type === 'Condenser') {
            ctx.fillStyle = 'rgba(105, 190, 226, .8)';
            ctx.fillRect(-108, -6, 216 * fraction, 12);
        }
        else if (type === 'Gas Collection Jar') {
            ctx.fillStyle = 'rgba(160, 211, 233, .6)';
            ctx.fillRect(-58, -94, 116, 192 * fraction);
            ctx.fillStyle = 'rgba(105, 190, 226, .7)';
            ctx.fillRect(-58, -94 + 192 * fraction, 116, 192 * (1 - fraction));
        }
        ctx.restore();
    }
    if (liquidGlassware.has(type) && ((state.selectedChemicals.length && state.currentLiquidVol > 0) || (shownSource && shownSource.volume_ml > 0))) {
        ctx.save();
        ctx.clip(body);
        const height = shownSource
            ? Math.min(130, Math.max(0, shownSource.volume_ml / shownSource.capacity_ml * 130))
            : Math.min(130, Math.max(12, state.currentLiquidVol * .85));
        const top = type === 'Evaporating Dish' || type === 'Petri Dish'
            ? 77 - Math.min(33, height * .35) : 98 - height;
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const wave = (x) => reducedMotion ? 0 : liquidSurfaceDisplacement(state, x, 0, 100, state.waveTime);
        const fluid = ctx.createLinearGradient(-95, 0, 95, 0);
        const fillColor = shownSource ? '#e7f6fa' : state.liquidColor;
        fluid.addColorStop(0, fillColor);
        fluid.addColorStop(.18, fillColor);
        fluid.addColorStop(.55, fillColor);
        fluid.addColorStop(.86, fillColor);
        fluid.addColorStop(1, fillColor);
        ctx.globalAlpha = .52;
        ctx.fillStyle = fluid;
        ctx.beginPath();
        ctx.moveTo(-110, top + wave(-110));
        for (let x = -106; x <= 110; x += 4)
            ctx.lineTo(x, top + wave(x));
        ctx.lineTo(110, 114);
        ctx.lineTo(-110, 114);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.clip();
        const bodyHalfWidth = shallow ? 95 : type === 'Sample Vial' ? 38 : type === 'Reagent Bottle' ? 69 : type === 'Dropping Funnel' ? 45 : 68;
        const surfaceHalfWidth = shallow ? 75 : type === 'Sample Vial' ? 32 : type === 'Reagent Bottle' ? 59 : type === 'Dropping Funnel' ? 35 : 55;
        paintLiquidAppearance(ctx, {
            centerX: 0,
            top,
            bottom: shallow ? 84 : 99,
            surfaceHalfWidth,
            bodyHalfWidth,
            color: fillColor,
        });
        ctx.restore();
    }
    ctx.strokeStyle = state.theme === 'dark' ? '#b5d8e7' : '#577c90';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.stroke(body);
    // A second inner contour makes the visible edge read as glass thickness.
    if (!['Evaporating Dish', 'Mortar and Pestle', 'Crucible', 'Condenser'].includes(type)) {
        ctx.save();
        ctx.translate(0, 1);
        ctx.scale(.955, .975);
        ctx.strokeStyle = 'rgba(255,255,255,.74)';
        ctx.lineWidth = 2;
        ctx.stroke(body);
        ctx.restore();
    }
    // The elliptical lip and inner edge give the vessel a visible glass wall.
    if (['Volumetric Flask', 'Round Bottom Flask', 'Florence Flask', 'Separatory Funnel', 'Dropping Funnel', 'Reagent Bottle', 'Gas Collection Jar', 'Sample Vial'].includes(type)) {
        const lipWidth = type === 'Gas Collection Jar' ? 57 : type === 'Reagent Bottle' ? 27 : type === 'Sample Vial' ? 29 : type === 'Dropping Funnel' ? 30 : type === 'Separatory Funnel' ? 20 : 14;
        const lipY = type === 'Reagent Bottle' ? -69 : type === 'Sample Vial' ? -90 : type === 'Gas Collection Jar' ? -93 : type === 'Separatory Funnel' || type === 'Dropping Funnel' ? -96 : -105;
        ctx.beginPath();
        ctx.ellipse(0, lipY, lipWidth, 5, 0, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(76,117,137,.86)';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, lipY + 2, Math.max(4, lipWidth - 4), 2.5, 0, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,.9)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, lipY + 4, lipWidth, 5, 0, 0, Math.PI);
        ctx.strokeStyle = 'rgba(61,119,143,.58)';
        ctx.lineWidth = 1.3;
        ctx.stroke();
    }
    // A bright edge and curved reflections give the thin glass its depth.
    ctx.save();
    ctx.clip(body);
    const shine = ctx.createLinearGradient(-90, 0, 90, 0);
    shine.addColorStop(0, 'rgba(255,255,255,.72)');
    shine.addColorStop(.12, 'rgba(255,255,255,.04)');
    shine.addColorStop(.75, 'rgba(255,255,255,.03)');
    shine.addColorStop(.94, 'rgba(255,255,255,.65)');
    ctx.fillStyle = shine;
    ctx.fillRect(-100, -110, 200, 225);
    const edge = ctx.createLinearGradient(-90, 0, 90, 0);
    edge.addColorStop(0, 'rgba(255,255,255,.7)');
    edge.addColorStop(.06, 'rgba(255,255,255,.02)');
    edge.addColorStop(.88, 'rgba(255,255,255,.01)');
    edge.addColorStop(1, 'rgba(255,255,255,.58)');
    ctx.fillStyle = edge;
    ctx.fillRect(-96, -110, 192, 225);
    ctx.restore();
    ctx.lineWidth = 2;
    if (type === 'Volumetric Flask') {
        ctx.beginPath();
        ctx.moveTo(-19, -49);
        ctx.lineTo(19, -49);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-8, -30);
        ctx.bezierCurveTo(-25, -4, -48, 27, -49, 55);
        ctx.strokeStyle = 'rgba(255,255,255,.72)';
        ctx.lineWidth = 3;
        ctx.stroke();
    }
    if (type === 'Separatory Funnel' || type === 'Dropping Funnel') {
        ctx.beginPath();
        ctx.moveTo(-24, 78);
        ctx.lineTo(24, 78);
        ctx.moveTo(0, 71);
        ctx.lineTo(0, 85);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, -95, type === 'Separatory Funnel' ? 21 : 30, 5, 0, 0, Math.PI * 2);
        ctx.stroke();
    }
    if (type === 'Burette') {
        // The virtual liquid volume is not a calibrated burette reading.
        ctx.strokeStyle = 'rgba(58,90,104,.8)';
        for (let mark = 0; mark <= 10; mark++) {
            const y = -97 + mark * 17;
            ctx.beginPath();
            ctx.moveTo(10, y);
            ctx.lineTo(mark % 2 ? 5 : 1, y);
            ctx.stroke();
        }
        ctx.strokeStyle = '#536d78';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-21, 88);
        ctx.lineTo(21, 88);
        ctx.moveTo(0, 80);
        ctx.lineTo(0, 97);
        ctx.stroke();
    }
    if (type === 'Filter funnel') {
        ctx.fillStyle = 'rgba(248,246,232,.88)';
        ctx.strokeStyle = 'rgba(155,169,164,.8)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-51, -49);
        ctx.lineTo(0, 30);
        ctx.lineTo(51, -49);
        ctx.quadraticCurveTo(0, -40, -51, -49);
        ctx.fill();
        ctx.stroke();
        if (state.precipitateColor) {
            ctx.fillStyle = state.precipitateColor;
            ctx.beginPath();
            ctx.ellipse(0, 10, 13, 4, 0, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    if (type === 'Reagent Bottle') {
        // Curved inner reflections keep the broad bottle distinct from the narrow vial.
        ctx.save();
        ctx.clip(body);
        const bottleDepth = ctx.createLinearGradient(-69, 0, 69, 0);
        bottleDepth.addColorStop(0, 'rgba(132,158,166,.18)');
        bottleDepth.addColorStop(.19, 'rgba(255,255,255,.32)');
        bottleDepth.addColorStop(.72, 'rgba(255,255,255,0)');
        bottleDepth.addColorStop(1, 'rgba(119,148,157,.2)');
        ctx.fillStyle = bottleDepth;
        ctx.fillRect(-69, -50, 138, 150);
        ctx.strokeStyle = 'rgba(255,255,255,.84)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-49, -28);
        ctx.quadraticCurveTo(-58, -25, -58, -8);
        ctx.lineTo(-58, 60);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(109,139,150,.36)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 87, 54, 7, 0, 0, Math.PI);
        ctx.stroke();
        ctx.restore();
        const open = Boolean(lids[type]);
        ctx.save();
        ctx.translate(open ? 56 : 0, open ? -34 : 0);
        if (open)
            ctx.rotate(.32);
        const stopper = ctx.createLinearGradient(-31, 0, 31, 0);
        stopper.addColorStop(0, 'rgba(124,145,153,.82)');
        stopper.addColorStop(.23, 'rgba(222,230,232,.98)');
        stopper.addColorStop(.72, 'rgba(194,211,216,.92)');
        stopper.addColorStop(1, 'rgba(109,133,142,.85)');
        ctx.fillStyle = stopper;
        ctx.strokeStyle = 'rgba(91,112,120,.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-22, -99);
        ctx.lineTo(22, -99);
        ctx.lineTo(20, -73);
        ctx.quadraticCurveTo(0, -69, -20, -73);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, -100, 29, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, -74, 24, 4, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.8)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-13, -94);
        ctx.lineTo(-12, -80);
        ctx.stroke();
        ctx.restore();
    }
    if (type === 'Sample Vial') {
        const width = type === 'Sample Vial' ? 64 : 84;
        const open = Boolean(lids[type]);
        ctx.save();
        ctx.translate(open ? width * .8 : 0, open ? -34 : 0);
        if (open)
            ctx.rotate(.35);
        const cap = ctx.createLinearGradient(-width / 2, 0, width / 2, 0);
        cap.addColorStop(0, '#566d77');
        cap.addColorStop(.4, '#a4bbc3');
        cap.addColorStop(1, '#49616b');
        ctx.fillStyle = cap;
        ctx.fillRect(-width / 2, -99, width, 17);
        ctx.strokeStyle = '#4c6570';
        ctx.lineWidth = 1;
        for (let x = -width / 2 + 5; x < width / 2; x += 8) {
            ctx.beginPath();
            ctx.moveTo(x, -97);
            ctx.lineTo(x, -83);
            ctx.stroke();
        }
        ctx.restore();
    }
    if (type === 'Crucible' || type === 'Petri Dish' || type === 'Desiccator') {
        ctx.beginPath();
        ctx.ellipse(0, type === 'Desiccator' ? -3 : type === 'Petri Dish' ? 20 : -6, type === 'Petri Dish' ? 95 : type === 'Desiccator' ? 80 : 62, 13, 0, 0, Math.PI * 2);
        ctx.stroke();
    }
    if (type === 'Evaporating Dish' || type === 'Mortar and Pestle') {
        const width = type === 'Evaporating Dish' ? 93 : 85;
        ctx.fillStyle = 'rgba(255,255,255,.76)';
        ctx.beginPath();
        ctx.ellipse(0, 16, width, 19, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#879d94';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, 19, width - 13, 10, 0, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(93,116,106,.55)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        if (type === 'Evaporating Dish') {
            ctx.beginPath();
            ctx.moveTo(83, 14);
            ctx.quadraticCurveTo(100, 8, 107, 16);
            ctx.strokeStyle = '#879d94';
            ctx.lineWidth = 3;
            ctx.stroke();
        }
    }
    if (type === 'Mortar and Pestle') {
        ctx.save();
        ctx.translate(24, -16);
        ctx.rotate(-.38);
        const pestle = ctx.createLinearGradient(-10, 0, 11, 0);
        pestle.addColorStop(0, '#869b90');
        pestle.addColorStop(.45, '#f8faf7');
        pestle.addColorStop(1, '#aab8ae');
        ctx.fillStyle = pestle;
        ctx.beginPath();
        ctx.roundRect(-10, -77, 20, 105, 9);
        ctx.fill();
        ctx.strokeStyle = '#81968c';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
    }
    if (type === 'Condenser') {
        // Liebig condenser: a straight vapor tube runs inside a separate water jacket.
        const jacket = ctx.createLinearGradient(0, -19, 0, 19);
        jacket.addColorStop(0, 'rgba(231,248,253,.94)');
        jacket.addColorStop(.24, 'rgba(133,198,220,.48)');
        jacket.addColorStop(.52, 'rgba(244,253,255,.25)');
        jacket.addColorStop(.82, 'rgba(94,164,191,.55)');
        jacket.addColorStop(1, 'rgba(225,246,252,.92)');
        ctx.fillStyle = jacket;
        ctx.fill(body);
        ctx.strokeStyle = '#668e9d';
        ctx.lineWidth = 2.5;
        ctx.stroke(body);
        // The center tube projects beyond both ends. End rings show jacket depth.
        const tube = ctx.createLinearGradient(0, -9, 0, 9);
        tube.addColorStop(0, '#eaf9fd');
        tube.addColorStop(.5, 'rgba(255,255,255,.42)');
        tube.addColorStop(1, '#75a9bb');
        ctx.fillStyle = tube;
        ctx.beginPath();
        ctx.roundRect(-139, -7, 278, 14, 7);
        ctx.fill();
        ctx.strokeStyle = '#608694';
        ctx.lineWidth = 2;
        ctx.stroke();
        for (const end of [-110, 110]) {
            ctx.beginPath();
            ctx.ellipse(end, 0, 7, 19, 0, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(241,252,255,.32)';
            ctx.fill();
            ctx.strokeStyle = '#628b9b';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.beginPath();
            ctx.ellipse(end, 0, 3.5, 14, 0, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(255,255,255,.75)';
            ctx.stroke();
        }
        // Water enters at the lower nozzle and leaves at the upper nozzle.
        for (const nozzle of [{ x: -70, side: -1 }, { x: 70, side: 1 }]) {
            const y = nozzle.side * 19;
            const stem = ctx.createLinearGradient(nozzle.x - 11, 0, nozzle.x + 11, 0);
            stem.addColorStop(0, '#8bb9c8');
            stem.addColorStop(.5, '#edfaff');
            stem.addColorStop(1, '#6c9cad');
            ctx.fillStyle = stem;
            ctx.beginPath();
            ctx.moveTo(nozzle.x - 8, y);
            ctx.lineTo(nozzle.x - 8, nozzle.side * 42);
            ctx.lineTo(nozzle.x + 8, nozzle.side * 42);
            ctx.lineTo(nozzle.x + 8, y);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#668d9c';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.beginPath();
            ctx.ellipse(nozzle.x, nozzle.side * 42, 8, 3, 0, 0, Math.PI * 2);
            ctx.fillStyle = '#eaf8fb';
            ctx.fill();
            ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(255,255,255,.82)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-98, -12);
        ctx.lineTo(98, -12);
        ctx.stroke();
        // A separate receiver holds only water actually condensed from heated vapor.
        const collected = Math.max(0, state.waterCondensateG);
        ctx.fillStyle = 'rgba(228,247,252,.64)';
        ctx.strokeStyle = '#7299a6';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(97, 31);
        ctx.lineTo(97, 84);
        ctx.quadraticCurveTo(120, 96, 143, 84);
        ctx.lineTo(143, 31);
        ctx.stroke();
        if (collected > 0) {
            const height = Math.min(43, 5 + collected * 1.2);
            ctx.fillStyle = 'rgba(100,189,227,.7)';
            ctx.beginPath();
            ctx.moveTo(99, 86 - height);
            ctx.lineTo(141, 86 - height);
            ctx.lineTo(141, 83);
            ctx.quadraticCurveTo(120, 92, 99, 83);
            ctx.closePath();
            ctx.fill();
        }
        const effectUntil = window.omnilabCondenserEffectUntil || 0;
        if (effectUntil > performance.now()) {
            const travel = 1 - (effectUntil - performance.now()) / 1800;
            ctx.fillStyle = 'rgba(72,169,210,.86)';
            for (let i = 0; i < 5; i++) {
                const x = -68 + ((travel * 180 + i * 31) % 180);
                ctx.beginPath();
                ctx.ellipse(x, 2 + Math.sin(i * 2) * 2, 3, 2, 0, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.beginPath();
            ctx.ellipse(120, 13 + travel * 34, 3, 5, 0, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    if (type === 'Crucible') {
        const open = Boolean(lids.Crucible);
        ctx.save();
        ctx.translate(open ? 75 : 0, open ? -37 : 0);
        if (open)
            ctx.rotate(.25);
        ctx.fillStyle = '#e8efeb';
        ctx.beginPath();
        ctx.ellipse(0, -8, 67, 13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#839a8e';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = '#d1ddd5';
        ctx.beginPath();
        ctx.ellipse(0, -18, 10, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
    if (type === 'Desiccator') {
        const open = Boolean(lids.Desiccator);
        ctx.fillStyle = '#708b93';
        ctx.fillRect(-79, -7, 158, 7);
        ctx.save();
        ctx.translate(open ? 67 : 0, open ? -63 : 0);
        if (open)
            ctx.rotate(.18);
        const dome = ctx.createLinearGradient(-80, -64, 80, 0);
        dome.addColorStop(0, 'rgba(202,234,243,.85)');
        dome.addColorStop(.55, 'rgba(255,255,255,.45)');
        dome.addColorStop(1, 'rgba(139,189,207,.8)');
        ctx.fillStyle = dome;
        ctx.beginPath();
        ctx.moveTo(-80, -7);
        ctx.quadraticCurveTo(-64, -58, 0, -62);
        ctx.quadraticCurveTo(64, -58, 80, -7);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#5e8291';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = '#7e9daa';
        ctx.beginPath();
        ctx.ellipse(0, -63, 13, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
    ctx.restore();
}
//# sourceMappingURL=glassware.js.map