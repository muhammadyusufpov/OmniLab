export function normalizeObservation(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        return undefined;
    const candidate = value;
    return typeof candidate.onset_seconds === 'number'
        && Number.isFinite(candidate.onset_seconds)
        && candidate.onset_seconds >= 0
        && typeof candidate.duration_seconds === 'number'
        && Number.isFinite(candidate.duration_seconds)
        && candidate.duration_seconds > 0
        && candidate.duration_seconds <= 3600
        && isNonEmptyString(candidate.remains)
        ? { onset_seconds: candidate.onset_seconds, duration_seconds: candidate.duration_seconds, remains: candidate.remains.trim() }
        : undefined;
}
const SUPPORTED_REACTION_EFFECTS = new Set([
    'explosion',
    'bubble',
    'precipitate',
    'fume',
    'none'
]);
const SUPPORTED_PRECIPITATE_COLORS = new Set([
    '#5ba7d1',
    '#f2c94c',
    '#f5f3ea'
]);
export function normalizePrecipitateColor(effect, color) {
    return effect === 'precipitate'
        && SUPPORTED_PRECIPITATE_COLORS.has(color)
        ? color
        : undefined;
}
export function normalizeReactionEffect(effect, precipitateColor) {
    if (effect === 'precipitate') {
        return normalizePrecipitateColor(effect, precipitateColor)
            ? 'precipitate'
            : 'none';
    }
    return SUPPORTED_REACTION_EFFECTS.has(effect)
        ? effect
        : 'none';
}
function isNonEmptyString(value) {
    return typeof value === 'string' && value.trim().length > 0;
}
export function parseSavedReactionResult(serializedReaction) {
    if (serializedReaction === null)
        return null;
    try {
        const parsedReaction = JSON.parse(serializedReaction);
        if (typeof parsedReaction !== 'object'
            || parsedReaction === null
            || Array.isArray(parsedReaction))
            return null;
        const candidate = parsedReaction;
        const equation = candidate.equation;
        const explanation = candidate.explanation;
        const safety = candidate.safety;
        if (!isNonEmptyString(equation)
            || !isNonEmptyString(explanation)
            || !isNonEmptyString(safety))
            return null;
        const safetyRules = safety.split('|').map(rule => rule.trim());
        if (safetyRules.length !== 3 || !safetyRules.every(rule => rule.length > 0)) {
            return null;
        }
        const normalizedEffect = normalizeReactionEffect(candidate.effect, candidate.precipitate_color);
        const effect = normalizedEffect === 'fume'
            && candidate.fume_color !== '#a25c36'
            && candidate.fume_color !== '#e8ecef'
            ? 'none' : normalizedEffect;
        const precipitateColor = normalizePrecipitateColor(effect, candidate.precipitate_color);
        const observation = normalizeObservation(candidate.observation);
        const solutionColor = typeof candidate.solution_color === 'string' && /^#[0-9a-f]{6}$/i.test(candidate.solution_color)
            ? candidate.solution_color : undefined;
        const fumeColor = effect === 'fume' && (candidate.fume_color === '#a25c36' || candidate.fume_color === '#e8ecef')
            ? candidate.fume_color : undefined;
        return {
            equation,
            explanation,
            safety,
            effect,
            ...(observation ? { observation } : {}),
            ...(solutionColor ? { solution_color: solutionColor } : {}),
            ...(fumeColor ? { fume_color: fumeColor } : {}),
            ...(precipitateColor
                ? { precipitate_color: precipitateColor }
                : {})
        };
    }
    catch {
        return null;
    }
}
//# sourceMappingURL=reactionResult.js.map