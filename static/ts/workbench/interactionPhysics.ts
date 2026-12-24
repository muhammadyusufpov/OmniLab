// Canvas-independent geometry for placing equipment on a shared workbench.
export interface Point { x: number; y: number }
export interface Station { id: string; point: Point; accepts: readonly string[] }

export function nearestStation(point: Point, kind: string, stations: readonly Station[], radius = 26): Station | null {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || radius < 0) return null;
    let nearest: Station | null = null;
    let best = radius * radius;
    for (const station of stations) {
        if (!station.accepts.includes(kind) && !station.accepts.includes('*')) continue;
        const distance = (point.x - station.point.x) ** 2 + (point.y - station.point.y) ** 2;
        if (distance <= best) { nearest = station; best = distance; }
    }
    return nearest;
}

export function pourFraction(sourceMl: number, amountMl: number): number | null {
    if (!Number.isFinite(sourceMl) || !Number.isFinite(amountMl) || sourceMl <= 0
        || amountMl <= 0 || amountMl > sourceMl) return null;
    return amountMl / sourceMl;
}
