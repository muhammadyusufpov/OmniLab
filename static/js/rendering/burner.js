export function burnerVerticalShift(canvas, state) {
    return state.burnerAttached ? Math.max(0, (670 - canvas.height) / 2) : 0;
}
export function burnerSupportY(canvas, state) {
    if (state.standActive && state.standBaseType === 'Bunsen Burner' && state.standClampType) {
        const scale = Math.min(1.35, Math.max(.8, canvas.width / 660));
        const bottom = state.standClampType === 'Evaporating Dish' ? 84 : state.standClampType === 'Crucible' ? 91 : 99;
        return canvas.height / 2 + 50 + state.standOffsetY - state.standHeight + bottom * scale + 5;
    }
    const cy = canvas.height / 2 + 50 + state.vesselOffsetY - burnerVerticalShift(canvas, state);
    if (!state.glasswareType)
        return cy - 40 + 108;
    const scale = Math.min(1.35, Math.max(.8, canvas.width / 660));
    const bottom = state.glasswareType === 'Evaporating Dish' ? 84 : state.glasswareType === 'Crucible' ? 91 : 99;
    return cy + bottom * scale + 5;
}
// A schematic burner and support. Flame geometry follows collar and gas state;
// no color is presented as a calibrated flame temperature.
export function drawBurner(ctx, cx, supportY, state, now, crucible = false) {
    const top = supportY + 65;
    const open = state.burnerAirSetting === 'open';
    const closed = state.burnerAirSetting === 'closed';
    const gas = state.burnerGasLevel === 'low' ? 0.7 : state.burnerGasLevel === 'high' ? 1.25 : 1;
    const height = (closed ? 51 : open ? 62 : 56) * gas * (1 + .035 * Math.sin(now / 137));
    const sway = Math.sin(now / (closed ? 160 : 300)) * (closed ? 3 : 1.3);
    ctx.save();
    // Three braced legs carry a gauze platform. The vessel bottom meets its top.
    ctx.strokeStyle = state.theme === 'dark' ? '#a7b7bf' : '#52636b';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 59, supportY + 3);
    ctx.lineTo(cx - 77, supportY + 170);
    ctx.moveTo(cx + 59, supportY + 3);
    ctx.lineTo(cx + 77, supportY + 170);
    ctx.moveTo(cx, supportY + 9);
    ctx.lineTo(cx + 15, supportY + 167);
    ctx.moveTo(cx - 66, supportY + 60);
    ctx.lineTo(cx + 66, supportY + 60);
    ctx.stroke();
    const gauze = ctx.createLinearGradient(cx, supportY - 5, cx, supportY + 12);
    gauze.addColorStop(0, '#d4dbda');
    gauze.addColorStop(1, '#6f8289');
    ctx.fillStyle = gauze;
    ctx.beginPath();
    ctx.ellipse(cx, supportY + 4, 61, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, supportY + 4, 59, 8, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = '#50646e';
    ctx.lineWidth = .65;
    for (let offset = -55; offset <= 55; offset += 7) {
        ctx.beginPath();
        ctx.moveTo(cx + offset, supportY - 6);
        ctx.lineTo(cx + offset, supportY + 14);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx - 62, supportY + offset * .13 + 4);
        ctx.lineTo(cx + 62, supportY + offset * .13 + 4);
        ctx.stroke();
    }
    ctx.restore();
    if (crucible) {
        ctx.strokeStyle = '#e5ddc5';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(cx - 26, supportY - 2);
        ctx.lineTo(cx + 26, supportY - 2);
        ctx.lineTo(cx, supportY + 16);
        ctx.closePath();
        ctx.stroke();
    }
    if (state.burnerActive) {
        const flame = ctx.createLinearGradient(cx, top, cx + sway, top - height);
        flame.addColorStop(0, closed ? '#ec841d' : '#1359bd');
        flame.addColorStop(.55, closed ? '#ffc843' : '#37aafa');
        flame.addColorStop(1, closed ? 'rgba(255,224,120,0)' : 'rgba(182,232,255,0)');
        ctx.shadowColor = closed ? '#ffb348' : '#67bbff';
        ctx.shadowBlur = closed ? 13 : 8;
        ctx.fillStyle = flame;
        ctx.beginPath();
        ctx.moveTo(cx - 13 * gas, top);
        ctx.quadraticCurveTo(cx - 20 * gas + sway, top - height * .48, cx + sway, top - height);
        ctx.quadraticCurveTo(cx + 20 * gas + sway, top - height * .48, cx + 13 * gas, top);
        ctx.fill();
        ctx.shadowBlur = 0;
        if (!closed) {
            const innerHeight = height * (open ? .55 : .42);
            const inner = ctx.createLinearGradient(cx, top, cx, top - innerHeight);
            inner.addColorStop(0, '#0c408f');
            inner.addColorStop(.7, '#136bc4');
            inner.addColorStop(1, 'rgba(164,223,255,.8)');
            ctx.fillStyle = inner;
            ctx.beginPath();
            ctx.moveTo(cx - 7 * gas, top);
            ctx.lineTo(cx, top - innerHeight);
            ctx.lineTo(cx + 7 * gas, top);
            ctx.fill();
        }
    }
    else if (state.burnerOffAtMs > 0 && now - state.burnerOffAtMs < 650) {
        ctx.strokeStyle = `rgba(148,166,166,${.28 * (1 - (now - state.burnerOffAtMs) / 650)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx, top - 2);
        ctx.quadraticCurveTo(cx + 5, top - 10, cx + 2, top - 20);
        ctx.stroke();
    }
    const metal = ctx.createLinearGradient(cx - 13, top, cx + 13, top);
    metal.addColorStop(0, '#233945');
    metal.addColorStop(.25, '#829ba8');
    metal.addColorStop(.55, '#d7e4e8');
    metal.addColorStop(1, '#314a57');
    ctx.fillStyle = '#263e4a';
    ctx.beginPath();
    ctx.ellipse(cx, top, 13, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = metal;
    ctx.fillRect(cx - 12, top + 2, 24, 88);
    ctx.fillStyle = '#142b37';
    ctx.fillRect(cx - 9, top + 38, 18, 9);
    // The rotating collar covers the intake by degrees.
    ctx.fillStyle = metal;
    ctx.fillRect(cx - 13, top + 36, closed ? 21 : open ? 6 : 13, 13);
    ctx.fillStyle = '#6d8590';
    ctx.fillRect(cx - 16, top + 34, 32, 4);
    ctx.fillStyle = metal;
    ctx.fillRect(cx - 34, top + 69, 23, 11);
    ctx.beginPath();
    ctx.ellipse(cx - 35, top + 74, 6, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    const base = ctx.createLinearGradient(cx, top + 87, cx, top + 105);
    base.addColorStop(0, '#9bb0b9');
    base.addColorStop(.4, '#4c6673');
    base.addColorStop(1, '#263b45');
    ctx.fillStyle = base;
    ctx.beginPath();
    ctx.ellipse(cx, top + 96, 60, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#213944';
    ctx.beginPath();
    ctx.ellipse(cx, top + 100, 59, 7, 0, 0, Math.PI);
    ctx.fill();
    ctx.restore();
}
//# sourceMappingURL=burner.js.map