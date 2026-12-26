export type GraduatedVessel = 'beaker' | 'tube';

export const scale = {
    beaker: {capacityMl: 100, topY: -55, bottomY: 96, roundedBottomRadius: 0, baseY: 106},
    tube: {capacityMl: 25, topY: -70, bottomY: 73, roundedBottomRadius: 35, baseY: 104}
} as const;

// The tube's rounded bottom is a hemisphere. Marks and liquid use one function.
export function graduationY(volume: number, capacity: number, topY: number, bottomY: number, roundedBottomRadius = 0): number {
    const straightHeight = bottomY - topY;
    const bottomEquivalentHeight = roundedBottomRadius * 2 / 3;
    const equivalentHeight = (straightHeight + bottomEquivalentHeight) * volume / capacity;
    if (equivalentHeight >= bottomEquivalentHeight) return bottomY - (equivalentHeight - bottomEquivalentHeight);
    const radius = roundedBottomRadius;
    let low = 0;
    let high = radius;
    for (let i = 0; i < 24; i++) {
        const h = (low + high) / 2;
        const equivalent = h * h * (radius - h / 3) / (radius * radius);
        if (equivalent < equivalentHeight) low = h;
        else high = h;
    }
    return bottomY + radius - (low + high) / 2;
}

export function fillHeightForVolume(vessel: GraduatedVessel, volumeMl: number): number {
    const s = scale[vessel];
    return s.baseY - graduationY(volumeMl, s.capacityMl, s.topY, s.bottomY, s.roundedBottomRadius);
}

export function validPourAmount(raw: string, remainingMl: number): number | null {
    const amount = Number(raw);
    return raw.trim() !== '' && Number.isInteger(amount) && amount > 0 && amount <= remainingMl ? amount : null;
}
