// Each outline is drawn in the lab canvas. The chemical fill comes from the
// same state as the existing vessels; this does not imply a new reaction model.
const outlines = {
    'Volumetric Flask': 'M-16 -104 L16 -104 L16 -45 L54 58 Q62 91 34 99 L-34 99 Q-62 91 -54 58 L-16 -45 Z',
    'Round Bottom Flask': 'M-13 -106 L13 -106 L13 -57 Q65 -37 65 37 Q65 99 0 99 Q-65 99 -65 37 Q-65 -37 -13 -57 Z',
    'Florence Flask': 'M-15 -105 L15 -105 L15 -51 Q65 -29 65 35 Q65 96 0 96 Q-65 96 -65 35 Q-65 -29 -15 -51 Z',
    'Separatory Funnel': 'M-28 -96 L28 -96 L28 -63 Q79 -45 69 15 Q63 54 12 72 L7 105 L-7 105 L-12 72 Q-63 54 -69 15 Q-79 -45 -28 -63 Z',
    'Dropping Funnel': 'M-30 -96 L30 -96 L30 -62 Q45 -41 39 23 Q35 54 11 65 L7 108 L-7 108 L-11 65 Q-35 54 -39 23 Q-45 -41 -30 -62 Z',
    'Reagent Bottle': 'M-38 -80 L38 -80 L38 -55 L57 -43 L57 80 Q57 93 44 93 L-44 93 Q-57 93 -57 80 L-57 -43 L-38 -55 Z',
    'Evaporating Dish': 'M-93 15 Q-80 82 0 84 Q80 82 93 15 Q50 30 0 30 Q-50 30 -93 15 Z',
    'Crucible': 'M-62 -3 L-48 77 Q-45 91 -31 91 L31 91 Q45 91 48 77 L62 -3 Z',
    'Mortar and Pestle': 'M-85 16 Q-72 80 -46 87 L46 87 Q72 80 85 16 Z',
    'Condenser': 'M-101 -26 L101 -26 L101 26 L-101 26 Z',
    'Distillation Flask': 'M-16 -104 L16 -104 L16 -49 L47 -35 L101 -35 L101 -22 L56 -22 Q70 0 66 39 Q60 99 0 99 Q-66 99 -66 39 Q-70 -22 -16 -49 Z',
    'Gas Collection Jar': 'M-57 -93 L57 -93 L57 86 Q57 98 44 98 L-44 98 Q-57 98 -57 86 Z',
    'Petri Dish': 'M-96 44 Q-96 81 0 81 Q96 81 96 44 L96 27 Q96 11 0 11 Q-96 11 -96 27 Z',
    'Sample Vial': 'M-29 -90 L29 -90 L29 -64 L38 -58 L38 84 Q38 96 25 96 L-25 96 Q-38 96 -38 84 L-38 -58 L-29 -64 Z',
    'Desiccator': 'M-80 -1 Q-70 -52 0 -54 Q70 -52 80 -1 L80 76 Q80 91 66 91 L-66 91 Q-80 91 -80 76 Z',
};
export const liquidGlassware = new Set([
    'Volumetric Flask', 'Round Bottom Flask', 'Florence Flask',
    'Separatory Funnel', 'Dropping Funnel', 'Reagent Bottle',
    'Evaporating Dish', 'Distillation Flask', 'Petri Dish', 'Sample Vial'
]);
export function drawGlassware(ctx, cx, cy, state) {
    const type = state.glasswareType || '';
    const outline = outlines[type];
    if (!outline)
        return;
    ctx.save();
    ctx.translate(cx, cy);
    const scale = Math.min(1.35, Math.max(.8, ctx.canvas.width / 660));
    ctx.scale(scale, scale);
    const body = new Path2D(outline);
    const glass = ctx.createLinearGradient(-95, 0, 95, 0);
    glass.addColorStop(0, 'rgba(163,205,224,.35)');
    glass.addColorStop(.2, 'rgba(239,251,255,.7)');
    glass.addColorStop(.75, 'rgba(222,244,252,.28)');
    glass.addColorStop(1, 'rgba(134,191,214,.4)');
    ctx.fillStyle = glass;
    ctx.fill(body);
    if (liquidGlassware.has(type) && state.selectedChemicals.length && state.currentLiquidVol > 0) {
        ctx.save();
        ctx.clip(body);
        const height = Math.min(130, Math.max(12, state.currentLiquidVol * .85));
        ctx.fillStyle = state.liquidColor;
        ctx.globalAlpha = .62;
        ctx.fillRect(-110, 98 - height, 220, height + 10);
        ctx.restore();
    }
    ctx.strokeStyle = state.theme === 'dark' ? '#b5d8e7' : '#577c90';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.stroke(body);
    ctx.lineWidth = 2;
    if (type === 'Volumetric Flask') {
        ctx.beginPath();
        ctx.moveTo(-20, -49);
        ctx.lineTo(20, -49);
        ctx.stroke();
    }
    if (type === 'Separatory Funnel' || type === 'Dropping Funnel') {
        ctx.beginPath();
        ctx.moveTo(-24, 78);
        ctx.lineTo(24, 78);
        ctx.moveTo(0, 71);
        ctx.lineTo(0, 85);
        ctx.stroke();
    }
    if (type === 'Reagent Bottle' || type === 'Sample Vial') {
        ctx.fillStyle = '#758d9e';
        ctx.fillRect(type === 'Sample Vial' ? -32 : -42, -99, type === 'Sample Vial' ? 64 : 84, 15);
    }
    if (type === 'Crucible' || type === 'Petri Dish' || type === 'Desiccator') {
        ctx.beginPath();
        ctx.ellipse(0, type === 'Desiccator' ? -3 : type === 'Petri Dish' ? 20 : -6, type === 'Petri Dish' ? 95 : 62, 13, 0, 0, Math.PI * 2);
        ctx.stroke();
    }
    if (type === 'Mortar and Pestle') {
        ctx.save();
        ctx.rotate(-.36);
        ctx.fillStyle = '#aab8c2';
        ctx.fillRect(13, -84, 14, 106);
        ctx.restore();
    }
    if (type === 'Condenser') {
        ctx.beginPath();
        ctx.moveTo(-108, 0);
        ctx.lineTo(108, 0);
        ctx.moveTo(-37, -26);
        ctx.lineTo(-37, -58);
        ctx.moveTo(42, 26);
        ctx.lineTo(42, 58);
        ctx.stroke();
    }
    ctx.restore();
}
//# sourceMappingURL=glassware.js.map