export function nearestStation(point, kind, stations, radius = 26) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || radius < 0)
        return null;
    let nearest = null;
    let best = radius * radius;
    for (const station of stations) {
        if (!station.accepts.includes(kind) && !station.accepts.includes('*'))
            continue;
        const distance = (point.x - station.point.x) ** 2 + (point.y - station.point.y) ** 2;
        if (distance <= best) {
            nearest = station;
            best = distance;
        }
    }
    return nearest;
}
export function pourFraction(sourceMl, amountMl) {
    if (!Number.isFinite(sourceMl) || !Number.isFinite(amountMl) || sourceMl <= 0
        || amountMl <= 0 || amountMl > sourceMl)
        return null;
    return amountMl / sourceMl;
}
//# sourceMappingURL=interactionPhysics.js.map