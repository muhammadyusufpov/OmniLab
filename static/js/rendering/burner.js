// A schematic burner and support. Flame geometry follows collar and gas state;
// no color is presented as a calibrated flame temperature.
export function drawBurner(ctx, cx, supportY, state, now, crucible = false) {
    const top = supportY + 68;
    const open = state.burnerAirSetting === 'open';
    const closed = state.burnerAirSetting === 'closed';
    const gas = state.burnerGasLevel === 'low' ? 0.7 : state.burnerGasLevel === 'high' ? 1.25 : 1;
    const height = (closed ? 52 : open ? 62 : 56) * gas;
    const sway = Math.sin(now / (closed ? 160 : 300)) * (closed ? 3 : 1.3);
    ctx.save();
    ctx.strokeStyle = state.theme === 'dark' ? '#a7b7bf' : '#607581';
    ctx.lineWidth = 4;
    // Tripod with wire gauze; a crucible rests on a ceramic triangle.
    ctx.beginPath();
    ctx.moveTo(cx - 68, supportY);
    ctx.lineTo(cx + 68, supportY);
    ctx.moveTo(cx - 56, supportY + 3);
    ctx.lineTo(cx - 78, supportY + 132);
    ctx.moveTo(cx + 56, supportY + 3);
    ctx.lineTo(cx + 78, supportY + 132);
    ctx.stroke();
    if (crucible) {
        ctx.strokeStyle = '#d9d4bf';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(cx - 26, supportY - 2);
        ctx.lineTo(cx + 26, supportY - 2);
        ctx.lineTo(cx, supportY + 16);
        ctx.closePath();
        ctx.stroke();
    }
    else {
        ctx.strokeStyle = '#a1adb0';
        ctx.lineWidth = 1;
        for (let x = -55; x <= 55; x += 11) {
            ctx.beginPath();
            ctx.moveTo(cx + x, supportY - 4);
            ctx.lineTo(cx + x, supportY + 4);
            ctx.stroke();
        }
    }
    if (state.burnerActive) {
        const flame = ctx.createLinearGradient(cx, top, cx + sway, top - height);
        flame.addColorStop(0, closed ? '#ec841d' : '#1359bd');
        flame.addColorStop(.55, closed ? '#ffc843' : '#37aafa');
        flame.addColorStop(1, closed ? 'rgba(255,224,120,0)' : 'rgba(182,232,255,0)');
        ctx.fillStyle = flame;
        ctx.beginPath();
        ctx.moveTo(cx - 13 * gas, top);
        ctx.quadraticCurveTo(cx - 20 * gas + sway, top - height * .48, cx + sway, top - height);
        ctx.quadraticCurveTo(cx + 20 * gas + sway, top - height * .48, cx + 13 * gas, top);
        ctx.fill();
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
    const metal = ctx.createLinearGradient(cx - 11, top, cx + 11, top);
    metal.addColorStop(0, '#344855');
    metal.addColorStop(.4, '#adbdc5');
    metal.addColorStop(1, '#344855');
    ctx.fillStyle = metal;
    ctx.fillRect(cx - 10, top, 20, 60);
    ctx.fillStyle = '#708c9b';
    ctx.fillRect(cx - 16, top + 37, 32, 11);
    // The collar covers the intake when closed and exposes it as it turns.
    ctx.fillStyle = closed ? '#708c9b' : '#142c38';
    ctx.fillRect(cx - 9, top + 39, open ? 14 : 8, 7);
    if (open) {
        ctx.fillStyle = '#547b93';
        ctx.fillRect(cx - 7, top + 40, 3, 5);
    }
    ctx.fillStyle = '#243944';
    ctx.fillRect(cx - 36, top + 60, 72, 12);
    ctx.restore();
}
//# sourceMappingURL=burner.js.map