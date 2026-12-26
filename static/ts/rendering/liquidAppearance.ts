interface LiquidAppearance {
    centerX: number;
    top: number;
    bottom: number;
    surfaceHalfWidth: number;
    bodyHalfWidth: number;
    color: string;
}

// Call inside the vessel and fluid clips. The surface follows the existing wave path.
export function paintLiquidAppearance(ctx: CanvasRenderingContext2D, liquid: LiquidAppearance): void {
    const { centerX, top, bottom, surfaceHalfWidth, bodyHalfWidth, color } = liquid;
    if (bottom <= top || surfaceHalfWidth <= 0) return;

    ctx.save();
    const height = bottom - top;
    const depth = ctx.createLinearGradient(0, top, 0, bottom);
    depth.addColorStop(0, 'rgba(255,255,255,.22)');
    depth.addColorStop(.22, 'rgba(255,255,255,.08)');
    depth.addColorStop(.72, 'rgba(255,255,255,0)');
    depth.addColorStop(1, 'rgba(255,255,255,.19)');
    ctx.fillStyle = depth;
    ctx.fillRect(centerX - bodyHalfWidth, top, bodyHalfWidth * 2, height);

    const sides = ctx.createLinearGradient(centerX - bodyHalfWidth, 0, centerX + bodyHalfWidth, 0);
    sides.addColorStop(0, 'rgba(255,255,255,.25)');
    sides.addColorStop(.13, 'rgba(255,255,255,.03)');
    sides.addColorStop(.72, 'rgba(255,255,255,0)');
    sides.addColorStop(1, 'rgba(255,255,255,.18)');
    ctx.fillStyle = sides;
    ctx.fillRect(centerX - bodyHalfWidth, top, bodyHalfWidth * 2, height);

    const surfaceDepth = Math.min(7, Math.max(2.5, surfaceHalfWidth * .065));
    ctx.fillStyle = 'rgba(255,255,255,.24)';
    ctx.beginPath();
    ctx.ellipse(centerX, top + surfaceDepth * .55, surfaceHalfWidth * .96, surfaceDepth, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = .2;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(centerX, top + surfaceDepth * .55, surfaceHalfWidth * .96, surfaceDepth, 0, 0, Math.PI);
    ctx.stroke();
    ctx.globalAlpha = 1;

    if (height > 18) {
        ctx.strokeStyle = 'rgba(255,255,255,.28)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(centerX, bottom - 4, bodyHalfWidth * .82, 6, 0, 0, Math.PI);
        ctx.stroke();
    }
    ctx.restore();
}
