import * as config from '../configuration/config.js';
import { burnerVerticalShift } from '../rendering/burner.js';
import {
    closeAllPopovers,
    refreshChemicalMenuGuidance,
    selectVessel
} from '../userInterface/ui.js';
import {
    cancelReactionEffects,
    drawVesselAndFluid,
    triggerThermalBlast
} from '../rendering/render.js';
import { capture, captureLabSetupStarted } from '../analytics/analytics.js';
import {
    bindFeedbackOpenCapture,
    buildFeedbackContactUrl,
    captureFeedbackPromptViewed
} from './feedback.js';
import {
    normalizeReactionEffect,
    normalizeObservation,
    normalizePrecipitateColor,
    parseSavedReactionResult,
    type ReactionResult
} from './reactionResult.js';
import {
    readStorageValue,
    removeStorageValue,
    writeStorageValue
} from '../storage/storage.js';
import { moveLiquid, pourIntoLiquid } from '../rendering/liquidMotion.js';
import { liquidGlassware } from '../rendering/glassware.js';
import { addToSecond, isSecondDestination, recordFirstAddition, resetTwoVessels } from './twoVessels.js';
import { syncAccessoryButtons } from '../apparatus/apparatus.js';
import { syncMolecularAtoms } from '../userInterface/molecularAtoms.js';
import { renderReactionSpecies } from './reactionSpecies.js';
import { fillHeightForVolume, scale, validPourAmount, type GraduatedVessel } from '../rendering/volumeScale.js';

const pouredVolumeKey = config.getLabStorageKey('savedPourVolumeMl');

function measuredVessel(): GraduatedVessel | null {
    const state = config.getLabState();
    return !state.glasswareType && !state.secondVesselVisible
        && (state.currentVessel === 'tube' || state.currentVessel === 'beaker')
        ? state.currentVessel : null;
}

function syncPourControl(message?: string): void {
    const control = document.getElementById('chemical-pour-control');
    const input = document.getElementById('chemical-pour-ml') as HTMLInputElement | null;
    const status = document.getElementById('chemical-pour-status');
    const vessel = measuredVessel();
    if (control) control.hidden = vessel === null;
    if (!vessel || !input || !status) return;
    const state = config.getLabState();
    const current = state.measuredVolumeMl;
    const remaining = scale[vessel].capacityMl - (current || 0);
    input.max = String(Math.max(0, remaining));
    status.textContent = message || (current !== null
        ? `${current} mL in vessel; ${remaining} mL capacity remains.`
        : state.selectedChemicals.length
            ? 'Volume unavailable for this setup. Reset to measure a new liquid.'
            : `Choose a liquid and enter 1–${scale[vessel].capacityMl} mL. Other changes hide the volume reading.`);
}

const DEFAULT_REACTION_INSTRUCTION = `
    <div class="text-center mt-5 lab-empty-state">
        <p class="lab-instruction mb-2">Choose a supported pair from Chemicals. Try <strong>Hydrogen and Oxygen</strong> or <strong>Hydrochloric acid and Sodium hydroxide</strong>.</p>
        <button type="button" class="lab-demo-link" data-prepare-sodium-chlorine>
            Prepare Sodium and Chlorine
            <span class="lab-control-arrow" aria-hidden="true">&rarr;</span>
        </button>
    </div>
`;
const DEMO_REACTION_INSTRUCTION = '<p class="text-center mt-5 lab-instruction">Loading this reaction in the lab...</p>';
const FIRST_EXPERIMENT_INSTRUCTION = `
    <div class="text-center mt-5 lab-empty-state">
        <p class="lab-instruction mb-2">Follow the highlighted control through four short steps. Your equation, explanation, and safety rules will appear here.</p>
    </div>
`;
let currentChatResult: { token: string; chemicals: string[] } | null = null;

export function getCurrentChatResultToken(): string | null {
    const current = config.getLabState().selectedChemicals;
    return currentChatResult && current.length === currentChatResult.chemicals.length
        && current.every((chemical, index) => chemical === currentChatResult?.chemicals[index])
        ? currentChatResult.token : null;
}
let activeAnalysisController: AbortController | null = null;
let currentAnalysisRunId = 0;
let observationTimer: ReturnType<typeof setTimeout> | null = null;

function stopObservationTimer(): void {
    if (observationTimer !== null) clearTimeout(observationTimer);
    observationTimer = null;
}

function getDefaultReactionInstruction(): string {
    return window.firstExperiment
        ? FIRST_EXPERIMENT_INSTRUCTION
        : DEFAULT_REACTION_INSTRUCTION;
}

function getAnalysisAvailabilityMessage(selectedChemicals: string[]): string {
    if (config.isSupportedReactionSetup(selectedChemicals)) {
        return 'Ready to analyze this supported reaction pair.';
    }
    if (selectedChemicals.length === 1) {
        if (config.getCompatibleReactionPartners(selectedChemicals[0]).length === 0) {
            return 'This substance has no supported reaction pair yet. You can inspect and save this setup.';
        }
        return 'Choose a compatible partner marked in Chemicals.';
    }
    if (selectedChemicals.length > 1) {
        return 'Analyze this pair to check for a verified reaction.';
    }
    return 'Add two chemicals from a supported reaction pair.';
}

function updateAnalysisAvailability(): void {
    const state = config.getLabState();
    const selectedChemicals = state.selectedChemicals;
    syncMolecularAtoms(selectedChemicals);
    const setupIsSupported = config.canAnalyzeInGlassware(state.glasswareType, selectedChemicals);
    const analyzeBtn = document.getElementById('btn-fire-analysis') as HTMLButtonElement | null;
    const availabilityMessage = document.getElementById('analysis-availability-message');

    if (analyzeBtn) {
        analyzeBtn.disabled = activeAnalysisController !== null || !setupIsSupported;
    }
    if (availabilityMessage) {
        availabilityMessage.textContent = config.isSourceGlassware(state.glasswareType)
            ? `${state.glasswareType} is for preparation or pouring. Transfer into a reaction vessel to analyze.`
            : getAnalysisAvailabilityMessage(selectedChemicals);
        availabilityMessage.hidden = !config.isSourceGlassware(state.glasswareType)
            && !(selectedChemicals.length === 1
                && config.getCompatibleReactionPartners(selectedChemicals[0]).length === 0);
    }
}

function setAnalysisPending(pending: boolean): void {
    const analyzeBtn = document.getElementById('btn-fire-analysis') as HTMLButtonElement | null;
    if (!analyzeBtn) return;

    analyzeBtn.setAttribute('aria-busy', pending ? 'true' : 'false');
    updateAnalysisAvailability();
    window.dispatchEvent(new Event('omnilab:analysis-state-changed'));
}

interface IncomingReactionResult extends Omit<ReactionResult, 'effect' | 'precipitate_color' | 'observation' | 'solution_color' | 'fume_color'> {
    effect?: unknown;
    precipitate_color?: unknown;
    observation?: unknown;
    solution_color?: unknown;
    fume_color?: unknown;
}

interface ReactionData {
    status: 'success' | 'error' | 'insufficient_input' | 'rate_limited' | 'no_reaction';
    message?: string;
    data?: IncomingReactionResult;
    result_token?: string;
}

function normalizeReactionResult(reaction: IncomingReactionResult): ReactionResult {
    const normalizedEffect = normalizeReactionEffect(
        reaction.effect,
        reaction.precipitate_color
    );
    const effect = normalizedEffect === 'fume'
        && reaction.fume_color !== '#a25c36'
        && reaction.fume_color !== '#e8ecef'
        ? 'none' : normalizedEffect;
    const precipitateColor = normalizePrecipitateColor(
        effect,
        reaction.precipitate_color
    );
    const observation = normalizeObservation(reaction.observation);
    const solutionColor = typeof reaction.solution_color === 'string' && isSupportedLiquidColor(reaction.solution_color)
        ? reaction.solution_color : undefined;
    const fumeColor = effect === 'fume' && (reaction.fume_color === '#a25c36' || reaction.fume_color === '#e8ecef')
        ? reaction.fume_color : undefined;
    return {
        equation: reaction.equation,
        explanation: reaction.explanation,
        safety: reaction.safety,
        effect,
        ...(observation ? { observation } : {}),
        ...(solutionColor ? { solution_color: solutionColor } : {}),
        ...(fumeColor ? { fume_color: fumeColor } : {}),
        ...(precipitateColor
            ? { precipitate_color: precipitateColor }
            : {})
    };
}

function isSupportedLiquidColor(color: string | null): color is string {
    return color !== null && /^#[0-9a-f]{6}$/i.test(color);
}

export function renderReactionResult(
    panel: HTMLElement,
    reaction: ReactionResult,
    selectedChemicals: string[]
): void {
    const matchingReactionGuides = config.getMatchingReactionGuides(
        selectedChemicals
    );
    const reactionStudyMarkup = matchingReactionGuides.length > 0
        ? `
            <nav class="reaction-study" aria-labelledby="reaction-study-title">
                <p class="reaction-study-label">Study this result</p>
                <h3 class="reaction-study-title" id="reaction-study-title">Follow the chemistry behind this result</h3>
                <div class="reaction-study-links">
                    ${matchingReactionGuides.map(guide => `
                    <a href="${guide.href}">
                        <span>${guide.title}</span>
                        <span aria-hidden="true">→</span>
                    </a>
                    `).join('')}
                </div>
            </nav>
        `
        : '';

    // This is the only supported pair with a sourced proton-transfer view.
    // A balanced equation alone does not establish a bond-change mechanism.
    const bondChangeMarkup = reaction.equation === 'HCl(aq) + NaOH(aq) -> NaCl(aq) + H2O(l)'
        && selectedChemicals.length === 2
        && selectedChemicals.includes('HCl')
        && selectedChemicals.includes('NaOH')
        ? `
            <section class="bond-change" aria-labelledby="bond-change-title">
                <div class="bond-change-heading">
                    <span class="bond-change-kicker">HCl + NaOH · aqueous neutralization</span>
                    <h3 id="bond-change-title">Review the structure change</h3>
                </div>
                <p class="bond-change-equation">H₃O⁺ + OH⁻ → 2H₂O</p>
                <div class="bond-change-navigation" aria-label="Structure comparison steps">
                    <button type="button" data-bond-step="0" aria-current="step">1 Before</button>
                    <button type="button" data-bond-step="1">2 Compare bonds</button>
                    <button type="button" data-bond-step="2">3 After</button>
                </div>
                <div class="bond-change-frame" aria-live="polite">
                    <div data-bond-frame="0">
                        <p class="bond-change-step-label">Before · dissolved reactants</p>
                        <div class="bond-change-structure" aria-label="Hydronium with three oxygen to hydrogen bonds plus hydroxide with one oxygen to hydrogen bond">H–O⁺(–H)–H <span>+</span> H–O⁻</div>
                        <p>Hydronium and hydroxide contain 2 oxygen atoms and 4 hydrogen atoms.</p>
                    </div>
                    <div data-bond-frame="1" hidden>
                        <p class="bond-change-step-label">Bond comparison · not an intermediate state</p>
                        <div class="bond-change-grid">
                            <div class="bond-change-step"><span class="bond-change-mark bond-change-broken">O–H bond breaks</span><p>Hydronium gives a proton.</p></div>
                            <div class="bond-change-step"><span class="bond-change-mark bond-change-formed">O–H bond forms</span><p>Hydroxide accepts that proton.</p></div>
                        </div>
                    </div>
                    <div data-bond-frame="2" hidden>
                        <p class="bond-change-step-label">After · water products</p>
                        <div class="bond-change-structure" aria-label="Two water molecules, each with two oxygen to hydrogen bonds">H–O–H <span>+</span> H–O–H</div>
                        <p>Two water molecules still contain 2 oxygen atoms and 4 hydrogen atoms.</p>
                    </div>
                </div>
                <div class="bond-change-controls"><button type="button" data-bond-previous disabled>Previous</button><span data-bond-position>Step 1 of 3</span><button type="button" data-bond-next>Next</button></div>
                <p class="bond-change-limit">These are before and after structures with a bond comparison, not timed reaction steps. This educational aid is not a verified simulation or a replacement for supervision.</p>
                <a href="https://openstax.org/books/chemistry-2e/pages/14-1-bronsted-lowry-acids-and-bases" target="_blank" rel="noopener noreferrer">Source: OpenStax Chemistry 2e, section 14.1</a>
            </section>
        `
        : '';

    panel.innerHTML = `
        <div class="lh-base spectrum-analysis-log animate__animated animate__fadeIn text-body-emphasis" style="font-size: 16px; line-height: 1.6; letter-spacing: 0.3px;">

            <div class="mb-4 core-equation-block p-3 bg-dark text-white rounded-4 shadow-lg border border-secondary border-opacity-25">
                <h3 class="h6 text-white-50 text-uppercase small fw-bold mb-2" style="letter-spacing: 1.5px;">
                    <span class="result-heading-mark me-2 text-info" aria-hidden="true">=</span>Chemical Equation Formula
                </h3>
                <div class="fs-5 text-center py-2 px-2 text-white border border-secondary border-opacity-50 rounded-3 reaction-equation"
                    style="font-family: 'Fira Code', monospace; font-weight: 500; background-color: #1e1e24; letter-spacing: 1.5px;"></div>
            </div>

            ${bondChangeMarkup}

            <div class="mb-4 conceptual-breakdown px-2">
                <h3 class="h6 text-body-secondary text-uppercase small fw-bold mb-2">
                    <span class="result-heading-mark me-2 text-info" aria-hidden="true">&equiv;</span>Analysis
                </h3>
                <div class="text-body-emphasis reaction-explanation" style="text-align: justify; text-justify: inter-word;"></div>
            </div>

            <div class="mb-4 px-2 reaction-observation" hidden>
                <h3 class="h6 text-body-secondary text-uppercase small fw-bold mb-2">Observation</h3>
                <p class="reaction-observation-timing"></p>
                <p class="reaction-observation-remains"></p>
            </div>

            <div class="alert alert-warning bg-warning-subtle border-warning border-start border-5 shadow-sm p-3 safety-matrix-block rounded-end">
                <h3 class="h6 text-uppercase small fw-bold mb-2 safety-heading">
                    <span class="result-heading-mark me-2 text-warning" aria-hidden="true">!</span>Safety rules
                </h3>
                <ul class="list-unstyled mb-0 small fw-medium safety-list"></ul>
            </div>

            ${reactionStudyMarkup}

            <aside class="reaction-feedback" aria-labelledby="reaction-feedback-title">
                <p class="reaction-feedback-label">Optional feedback</p>
                <h3 class="reaction-feedback-title" id="reaction-feedback-title">Help us understand your goal</h3>
                <a class="reaction-feedback-link" href="#" aria-label="Answer two quick questions in OmniLab">
                    Answer two quick questions
                    <span class="lab-control-arrow" aria-hidden="true">&nearr;</span>
                </a>
                <p class="reaction-feedback-note">Stays in OmniLab. No lab details are added.</p>
            </aside>

        </div>
    `;

    const equation = panel.querySelector<HTMLElement>('.reaction-equation');
    const explanation = panel.querySelector<HTMLElement>('.reaction-explanation');
    const safetyList = panel.querySelector<HTMLUListElement>('.safety-list');
    const feedbackLink = panel.querySelector<HTMLAnchorElement>('.reaction-feedback-link');
    if (!equation || !explanation || !safetyList || !feedbackLink) return;

    equation.textContent = reaction.equation;
    const species = renderReactionSpecies(reaction.equation);
    if (species) equation.closest('.core-equation-block')?.insertAdjacentElement('afterend', species);
    explanation.textContent = reaction.explanation;
    const observationBlock = panel.querySelector<HTMLElement>('.reaction-observation');
    if (reaction.observation && observationBlock) {
        observationBlock.hidden = false;
        const timing = observationBlock.querySelector<HTMLElement>('.reaction-observation-timing');
        const remains = observationBlock.querySelector<HTMLElement>('.reaction-observation-remains');
        if (timing) timing.textContent = `Starts after about ${reaction.observation.onset_seconds} s; visible process lasts about ${reaction.observation.duration_seconds} s. Timing depends on amount and concentration.`;
        if (remains) remains.textContent = `At the end: ${reaction.observation.remains}`;
    }
    feedbackLink.href = buildFeedbackContactUrl();
    bindFeedbackOpenCapture(feedbackLink);
    captureFeedbackPromptViewed(feedbackLink);

    const bondSection = panel.querySelector<HTMLElement>('.bond-change');
    if (bondSection) {
        const steps = Array.from(bondSection.querySelectorAll<HTMLButtonElement>('[data-bond-step]'));
        const frames = Array.from(bondSection.querySelectorAll<HTMLElement>('[data-bond-frame]'));
        const previous = bondSection.querySelector<HTMLButtonElement>('[data-bond-previous]');
        const next = bondSection.querySelector<HTMLButtonElement>('[data-bond-next]');
        const position = bondSection.querySelector<HTMLElement>('[data-bond-position]');
        let currentStep = 0;
        const showStep = (index: number): void => {
            currentStep = Math.max(0, Math.min(frames.length - 1, index));
            frames.forEach((frame, frameIndex) => { frame.hidden = frameIndex !== currentStep; });
            steps.forEach((step, stepIndex) => {
                if (stepIndex === currentStep) step.setAttribute('aria-current', 'step');
                else step.removeAttribute('aria-current');
            });
            if (previous) previous.disabled = currentStep === 0;
            if (next) next.disabled = currentStep === frames.length - 1;
            if (position) position.textContent = `Step ${currentStep + 1} of ${frames.length}`;
        };
        steps.forEach((step, index) => step.addEventListener('click', () => showStep(index)));
        previous?.addEventListener('click', () => showStep(currentStep - 1));
        next?.addEventListener('click', () => showStep(currentStep + 1));
    }

    const safetyPoints = reaction.safety
        .split('|')
        .map(point => point.trim())
        .filter(point => point.length > 0);

    for (const point of safetyPoints.length > 0 ? safetyPoints : [reaction.safety]) {
        const item = document.createElement('li');
        item.className = 'mb-2';

        const icon = document.createElement('span');
        icon.className = 'safety-rule-mark me-2';
        icon.setAttribute('aria-hidden', 'true');
        icon.textContent = '!';

        item.append(icon, document.createTextNode(point));
        safetyList.append(item);
    }
}

function renderStatusMessage(
    panel: HTMLElement,
    title: string,
    message: string,
    kind: 'info' | 'danger'
): void {
    panel.innerHTML = kind === 'info'
        ? `
            <div class="alert alert-info bg-info-subtle text-info-emphasis border-info border-start border-5 shadow-sm p-3 rounded-end" role="status">
                <h3 class="h6 fw-bold mb-2"></h3>
                <p class="mb-0"></p>
            </div>
        `
        : '<div class="alert alert-danger bg-danger-subtle text-danger-emphasis border-danger" role="alert"></div>';

    if (kind === 'info') {
        const heading = panel.querySelector<HTMLElement>('h3');
        const body = panel.querySelector<HTMLElement>('p');
        if (heading) heading.textContent = title;
        if (body) body.textContent = message;
        return;
    }

    const body = panel.querySelector<HTMLElement>('[role="alert"]');
    if (body) body.textContent = `${title}: ${message}`;
}

function renderReactionRetry(panel: HTMLElement): void {
    panel.innerHTML = `
        <div class="lab-analysis-fallback" role="status">
            <p>We couldn't complete this analysis. Please try again.</p>
            <a href="/guides/">Guides</a>
        </div>
    `;
}

export function setupCanvasDrag(): void {
    if (!config.canvas) return;

    config.canvas.addEventListener('mousedown', function(e: MouseEvent) {
        if (!config.canvas) return;
        const rect = config.canvas.getBoundingClientRect();
        const mouseX = (e.clientX - rect.left) * config.canvas.width / rect.width;
        const mouseY = (e.clientY - rect.top) * config.canvas.height / rect.height;

        const state = config.getLabState();
        if (!state.apparatusSelected && !state.standActive) return;
        const standCx = config.canvas.width / 2 + state.standOffsetX;
        const standCy = config.canvas.height / 2 + 50 + state.standOffsetY;
        const activeType = state.glasswareType || ({flask: 'Erlenmeyer Flask', beaker: 'Laboratory Beaker',
            tube: 'Graduated Test Tube', cylinder: 'Graduated Cylinder'} as const)[state.currentVessel];
        const attached = state.standActive && (state.standBaseType === activeType || state.standClampType === activeType);
        const attachedY = state.standClampType === activeType ? standCy - state.standHeight : standCy;
        if (attached && Math.abs(mouseX - standCx) < 75 && Math.abs(mouseY - attachedY) < 100) {
            config.updateLabState({isDragging: true, dragTarget: 'stand', dragStartX: e.clientX, dragStartY: e.clientY});
            return;
        }
        const rod = state.standActive && Math.abs(mouseX - (standCx + 146)) < 25
            && mouseY > standCy - 335 && mouseY < standCy + 120;
        const base = state.standActive && mouseX > standCx - 105 && mouseX < standCx + 205
            && Math.abs(mouseY - (standCy + 111)) < 24;
        if (rod || base) {
            config.updateLabState({isDragging: true, dragTarget: 'stand', dragStartX: e.clientX, dragStartY: e.clientY});
            return;
        }
        let cx = config.vesselCenterX();
        let cy = config.canvas.height / 2 + 50 + state.vesselOffsetY - burnerVerticalShift(config.canvas, state);
        const currentCy = state.burnerAttached ? cy - 40 : cy;
        let clickRadius = state.currentVessel === 'flask' ? 110 : (state.currentVessel === 'beaker' ? 90 : 40);

        if (Math.abs(mouseX - cx) < clickRadius && mouseY > currentCy - 100 && mouseY < currentCy + 110) {
            config.updateLabState({
                isDragging: true,
                dragTarget: 'vessel',
                dragStartX: e.clientX,
                dragStartY: e.clientY
            });
        }
    });

    window.addEventListener('mousemove', function(e: MouseEvent) {
        const state = config.getLabState();
        if (!state.isDragging) return;

        const rect = config.canvas?.getBoundingClientRect();
        const dx = (e.clientX - state.dragStartX) * (rect ? config.canvas!.width / rect.width : 1);
        const dy = (e.clientY - state.dragStartY) * (rect ? config.canvas!.height / rect.height : 1);

        if (state.dragTarget === 'stand') {
            config.updateLabState({standOffsetX: state.standOffsetX + dx, standOffsetY: state.standOffsetY + dy,
                dragStartX: e.clientX, dragStartY: e.clientY});
            return;
        }

        config.updateLabState({
            vesselOffsetX: state.vesselOffsetX + dx,
            vesselOffsetY: state.vesselOffsetY + dy,
            dragStartX: e.clientX,
            dragStartY: e.clientY,
            ...(state.currentLiquidVol > 0 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
                ? moveLiquid(state, dx, dy, state.currentVessel)
                : {})
        });
    });

    window.addEventListener('mouseup', function() {
        config.updateLabState({ isDragging: false, dragTarget: null });
    });
}

export function allowDrop(ev: DragEvent): void {
    ev.preventDefault();
}

export function addChemicalToLab(
    name: string,
    color: string,
    streamX: number = config.canvas ? config.canvas.width / 2 : 0
): void {
    const state = config.getLabState();
    if (state.glasswareType === 'Volumetric Flask') {
        const status = document.getElementById('glassware-status');
        if (status) status.textContent = 'Use the measured NaCl preparation steps for this flask. Other additions and reactions are blocked.';
        return;
    }
    if (state.glasswareType && !liquidGlassware.has(state.glasswareType)) {
        const status = document.getElementById('glassware-status');
        if (status) status.textContent = `${state.glasswareType} cannot receive a liquid chemical in this lab setup.`;
        return;
    }
    if (!isSecondDestination() && !config.canReceiveInGlassware(state.glasswareType, state.selectedChemicals, [name])) {
        const status = document.getElementById('glassware-status');
        if (status) status.textContent = `${state.glasswareType} holds one substance. Use a reaction vessel to combine chemicals.`;
        return;
    }
    currentChatResult = null;
    if (isSecondDestination()) {
        addToSecond(name, color);
        closeAllPopovers();
        return;
    }
    if (state.filterProgress > 0) {
        const status = document.getElementById('apparatus-status');
        if (status) status.textContent = 'Reset the setup before adding a chemical after filtration.';
        return;
    }
    if (state.watchGlassActive) {
        const status = document.getElementById('apparatus-status');
        if (status) status.textContent = 'Remove the watch glass cover before adding a chemical.';
        return;
    }

    const repeatedVessel = measuredVessel();
    const repeatedChemical = state.chemicalDatabase.find(item => item.id === name);
    if (state.selectedChemicals.includes(name) && repeatedVessel && state.measuredVolumeMl !== null
        && (repeatedChemical?.state === 'liquid' || repeatedChemical?.state === 'aqueous')) {
        if (state.measuredVolumeMl === scale[repeatedVessel].capacityMl) {
            syncPourControl('Vessel is full. Reset or choose another vessel.');
            return;
        }
        const input = document.getElementById('chemical-pour-ml') as HTMLInputElement | null;
        const addedMl = validPourAmount(input?.value || '', scale[repeatedVessel].capacityMl - state.measuredVolumeMl);
        if (addedMl === null) {
            syncPourControl(`Enter a whole number from 1 to ${scale[repeatedVessel].capacityMl - state.measuredVolumeMl} mL before adding this liquid.`);
            input?.focus();
            return;
        }
        const measuredVolumeMl = state.measuredVolumeMl + addedMl;
        config.updateLabState({
            measuredVolumeMl,
            targetLiquidVol: fillHeightForVolume(repeatedVessel, measuredVolumeMl),
            streamColor: color,
            streamActive: true,
            streamX,
            ...(!window.matchMedia('(prefers-reduced-motion: reduce)').matches ? pourIntoLiquid(state, state.currentVessel) : {})
        });
        writeStorageValue(pouredVolumeKey, String(measuredVolumeMl));
        syncPourControl();
        closeAllPopovers();
        return;
    }

    if (!state.selectedChemicals.includes(name)) {
        const vessel = measuredVessel();
        const chemical = state.chemicalDatabase.find(item => item.id === name);
        const isLiquid = chemical?.state === 'liquid' || chemical?.state === 'aqueous';
        const previousMeasuredMl = state.selectedChemicals.length === 0 ? 0 : state.measuredVolumeMl;
        let addedMl: number | null = null;
        if (vessel && isLiquid && previousMeasuredMl !== null) {
            if (previousMeasuredMl === scale[vessel].capacityMl) {
                syncPourControl('Vessel is full. Reset or choose another vessel.');
                return;
            }
            const input = document.getElementById('chemical-pour-ml') as HTMLInputElement | null;
            addedMl = validPourAmount(input?.value || '', scale[vessel].capacityMl - previousMeasuredMl);
            if (addedMl === null) {
                syncPourControl(`Enter a whole number from 1 to ${scale[vessel].capacityMl - previousMeasuredMl} mL before adding this liquid.`);
                input?.focus();
                return;
            }
        }
        const measuredVolumeMl = addedMl === null ? null : previousMeasuredMl! + addedMl;
        // A chemical picked first needs a visible vessel to receive it.
        if (!state.apparatusSelected) selectVessel(state.currentVessel);
        // A result belongs to the exact setup that produced it. Clear its cues
        // before the new chemical enters the vessel, including any running effect.
        currentAnalysisRunId += 1;
        stopObservationTimer();
        activeAnalysisController?.abort();
        activeAnalysisController = null;
        removeStorageValue(config.getLabStorageKey('savedReaction'));
        cancelReactionEffects();
        config.updateLabState({ isBubbling: false, precipitateColor: null, precipitateStartedAtMs: 0, fumeColor: null, fumeStartedAtMs: 0, fumeEndsAtMs: 0 });
        const resultPanel = document.getElementById('ai-response-content');
        if (resultPanel) resultPanel.innerHTML = getDefaultReactionInstruction();
        setAnalysisPending(false);
        const updatedChemicals = [...state.selectedChemicals, name];
        const sodiumChlorineSetup = updatedChemicals.includes('Na') &&
            updatedChemicals.every(chemical => chemical === 'Na' || chemical === 'Cl2');
        const targetVol = sodiumChlorineSetup ? 0 : measuredVolumeMl !== null && vessel
            ? fillHeightForVolume(vessel, measuredVolumeMl)
            : Math.min(updatedChemicals.length * 30, 210) - state.pipetteAmount;

        config.updateLabState({
            selectedChemicals: updatedChemicals,
            waterTemperatureC: 25,
            waterVaporizedFraction: 0,
            waterCondensateG: 0,
            waterBoilIntensity: 0,
            liquidColor: sodiumChlorineSetup ? state.liquidColor : color,
            solidSampleColor: sodiumChlorineSetup ? '#e09f25' : null,
            streamColor: color,
            streamActive: !sodiumChlorineSetup,
            streamX,
            targetLiquidVol: targetVol,
            measuredVolumeMl,
            filterProgress: 0,
            filteredLiquidVol: 0,
            ...(state.targetLiquidVol > 0 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
                ? pourIntoLiquid(state, state.currentVessel)
                : {})
        });

        if (updatedChemicals.length === 1) {
            captureLabSetupStarted({
                vessel: state.currentVessel,
                burner_active: state.burnerActive,
                ...config.getLabEntryAttribution()
            });
        }

        writeStorageValue(
            config.getLabStorageKey('savedChemicals'),
            JSON.stringify(updatedChemicals)
        );
        writeStorageValue(config.getLabStorageKey('savedLiquidColor'), color);
        if (measuredVolumeMl !== null) writeStorageValue(pouredVolumeKey, String(measuredVolumeMl));
        else removeStorageValue(pouredVolumeKey);
        recordFirstAddition(name);
        syncPourControl();

        const mixtureEl = document.getElementById('current-mixture');
        if (mixtureEl) {
            mixtureEl.innerText = updatedChemicals.join(' + ');
        }

        const chemicalCard = document.querySelector<HTMLElement>(
            `.chemical-card[data-name="${name}"]`
        );
        chemicalCard?.setAttribute('aria-pressed', 'true');
    }
    refreshChemicalMenuGuidance();
    updateAnalysisAvailability();
    closeAllPopovers();
}

export function drop(ev: DragEvent): void {
    ev.preventDefault();
    if (!config.canvas || !ev.dataTransfer) return;

    const id = ev.dataTransfer.getData("text");
    const element = document.getElementById(id);
    if (!element) return;

    const name = element.getAttribute('data-name');
    const color = element.getAttribute('data-color');
    if (!name || !color) return;

    const rect = config.canvas.getBoundingClientRect();
    addChemicalToLab(name, color, ev.clientX - rect.left);
}

export function resetLaboratory(): void {
    currentChatResult = null;
    stopObservationTimer();
    resetTwoVessels();
    removeStorageValue(config.getLabStorageKey('savedChemicals'));
    removeStorageValue(config.getLabStorageKey('savedLiquidColor'));
    removeStorageValue(pouredVolumeKey);
    removeStorageValue(config.getLabStorageKey('savedReaction'));
    removeStorageValue(config.getLabStorageKey('savedGlasswareType'));

    currentAnalysisRunId += 1;
    activeAnalysisController?.abort();
    activeAnalysisController = null;
    cancelReactionEffects();

    config.updateLabState({
        selectedChemicals: [],
        apparatusSelected: false,
        glasswareType: null,
        burnerActive: false,
        burnerAttached: false,
        burnerGasLevel: 'medium',
        burnerAirSetting: 'half',
        burnerOffAtMs: 0,
        waterTemperatureC: 25,
        waterVaporizedFraction: 0,
        waterCondensateG: 0,
        waterBoilIntensity: 0,
        clampActive: false,
        standActive: false,
        standBaseType: null,
        standClampType: null,
        standHeight: 200,
        standOffsetX: 0,
        standOffsetY: 0,
        standBaseSample: null,
        standClampSample: null,
        standValveOpen: false,
        watchGlassActive: false,
        targetLiquidVol: 0,
        currentLiquidVol: 0,
        measuredVolumeMl: null,
        liquidColor: '#3399ff',
        solidSampleColor: null,
        streamColor: '#ffffff',
        splashParticles: [],
        ambientBubbles: [],
        smokeParticles: [],
        explosionParticles: [],
        isBubbling: false,
        precipitateColor: null,
        precipitateStartedAtMs: 0,
        fumeColor: null,
        fumeStartedAtMs: 0,
        fumeEndsAtMs: 0,
        streamActive: false,
        vesselOffsetX: 0,
        vesselOffsetY: 0,
        liquidTilt: 0,
        liquidTiltVelocity: 0,
        liquidRipple: 0,
        liquidRippleVelocity: 0,
        pipetteAmount: 0,
        stirringUntil: 0,
        filterProgress: 0,
        filteredLiquidVol: 0
    });
    const glasswareStatus = document.getElementById('glassware-status');
    if (glasswareStatus) glasswareStatus.textContent = '';
    window.dispatchEvent(new CustomEvent('omnilab:glassware-selected', { detail: { type: null } }));
    document.querySelectorAll('.chemical-card').forEach(card => {
        card.setAttribute('aria-pressed', 'false');
    });
    document.querySelectorAll('.apparatus-option-card[id^="opt-"]').forEach(card => {
        card.classList.remove('selected');
        card.setAttribute('aria-pressed', 'false');
    });
    for (const id of ['tool-clamp', 'tool-watch-glass']) {
        const button = document.getElementById(id);
        button?.classList.remove('selected');
        button?.setAttribute('aria-pressed', 'false');
    }
    refreshChemicalMenuGuidance();
    setAnalysisPending(false);

    const mixtureEl = document.getElementById('current-mixture');
    if (mixtureEl) {
        mixtureEl.innerText = "Empty Vessel";
    }

    const panel = document.getElementById('ai-response-content');
    if (panel) {
        panel.innerHTML = getDefaultReactionInstruction();
    }
    drawVesselAndFluid();
    syncPourControl();
    window.omnilabMarkLabSaved?.();
}

window.addEventListener?.('omnilab:vessels-changed', updateAnalysisAvailability);
window.addEventListener?.('omnilab:apparatus-changed', updateAnalysisAvailability);
window.addEventListener?.('omnilab:apparatus-changed', () => syncPourControl());
window.addEventListener?.('omnilab:vessels-changed', () => syncPourControl());
window.addEventListener?.('omnilab:vessel-transfer', () => {
    currentAnalysisRunId += 1;
    activeAnalysisController?.abort();
    activeAnalysisController = null;
    removeStorageValue(config.getLabStorageKey('savedReaction'));
    cancelReactionEffects();
    config.updateLabState({ isBubbling: false, precipitateColor: null, precipitateStartedAtMs: 0, fumeColor: null, fumeStartedAtMs: 0, fumeEndsAtMs: 0 });
    const panel = document.getElementById('ai-response-content');
    if (panel) panel.innerHTML = getDefaultReactionInstruction();
    setAnalysisPending(false);
});

function getCsrfToken(): string {
    const pageToken = document.querySelector<HTMLInputElement>('input[name="csrfmiddlewaretoken"]')?.value;
    if (pageToken) return pageToken;
    const cookiePrefix = 'csrftoken=';
    const csrfCookie = document.cookie
        .split(';')
        .map(cookie => cookie.trim())
        .find(cookie => cookie.startsWith(cookiePrefix));

    return csrfCookie
        ? decodeURIComponent(csrfCookie.slice(cookiePrefix.length))
        : '';
}

export function fireAIAnalysis(): void {
    if (activeAnalysisController) return;

    const state = config.getLabState();
    if (!config.canAnalyzeInGlassware(state.glasswareType, state.selectedChemicals)) {
        updateAnalysisAvailability();
        return;
    }

    const panel = document.getElementById('ai-response-content');
    if (!panel) return;
    stopObservationTimer();

    const requestController = new AbortController();
    activeAnalysisController = requestController;
    setAnalysisPending(true);
    const analysisRunId = ++currentAnalysisRunId;
    currentChatResult = null;
    const analysisStartedAt = performance.now();
    capture('reaction_analysis_started', {
        chemical_count: state.selectedChemicals.length,
        vessel: state.currentVessel,
        burner_active: state.burnerActive
    });

    panel.innerHTML = '<div class="text-center mt-5"><div class="spinner-border text-primary" role="status"></div><p class="mt-2 fw-bold text-body-secondary">Analyzing chemical reaction...</p></div>';

    let formData = new FormData();
    formData.append('query', state.selectedChemicals.join(' + '));
    formData.append('heat', String(state.burnerActive && state.burnerAttached));
    formData.append('lab_sample', 'true');

    const sendAnalysis = (token: string) => fetch('/ai_insights/', {
        method: 'POST',
        headers: {
            'X-CSRFToken': token
        },
        body: formData,
        credentials: 'same-origin',
        signal: requestController.signal
    });
    sendAnalysis(getCsrfToken())
    .then(async (res) => {
        if (res.status !== 403) return res;
        const page = await fetch('/lab/', { credentials: 'same-origin', cache: 'no-store', signal: requestController.signal });
        const html = page.ok ? await page.text() : '';
        const freshToken = new DOMParser().parseFromString(html, 'text/html')
            .querySelector<HTMLInputElement>('input[name="csrfmiddlewaretoken"]')?.value;
        return sendAnalysis(freshToken || getCsrfToken());
    })
    .then(async (res) => {
        if (!res.headers.get('content-type')?.includes('application/json')) throw new Error('Invalid analysis response');
        return res.text();
    })
    .then(rawText => {
        if (analysisRunId !== currentAnalysisRunId) return;
        const cleanedText = rawText.replace(/[\n\r\t]/g, ' ');
        const resData: ReactionData = JSON.parse(cleanedText);

        if (resData.status === 'rate_limited') {
            capture('reaction_analysis_failed', {
                stage: 'rate_limited',
                duration_ms: Math.round(performance.now() - analysisStartedAt)
            });
            renderStatusMessage(
                panel,
                'Please wait before trying again',
                resData.message || 'This network has reached its reaction analysis limit.',
                'info'
            );
        } else if (resData.status === 'no_reaction') {
            currentChatResult = null;
            removeStorageValue(config.getLabStorageKey('savedReaction'));
            cancelReactionEffects();
            config.updateLabState({ isBubbling: false, precipitateColor: null, precipitateStartedAtMs: 0, fumeColor: null, fumeStartedAtMs: 0, fumeEndsAtMs: 0 });
            renderStatusMessage(panel, 'No modeled reaction', resData.message || 'The substances remain mixed.', 'info');
            capture('reaction_analysis_completed', {
                chemical_count: state.selectedChemicals.length,
                vessel: state.currentVessel,
                effect: 'no_reaction',
                duration_ms: Math.round(performance.now() - analysisStartedAt),
                ...config.getLabEntryAttribution()
            });
        } else if (resData.status === 'insufficient_input') {
            capture('reaction_analysis_failed', {
                stage: 'insufficient_input',
                duration_ms: Math.round(performance.now() - analysisStartedAt)
            });
            removeStorageValue(config.getLabStorageKey('savedReaction'));
            renderStatusMessage(
                panel,
                'Try a different setup',
                resData.message || 'Add another selected chemical and try again.',
                'info'
            );
        } else if (resData.status === 'success' && resData.data) {
            const reaction = normalizeReactionResult(resData.data);
            currentChatResult = typeof resData.result_token === 'string'
                ? { token: resData.result_token, chemicals: [...state.selectedChemicals] }
                : null;
            capture('reaction_analysis_completed', {
                chemical_count: state.selectedChemicals.length,
                vessel: state.currentVessel,
                effect: reaction.effect,
                duration_ms: Math.round(performance.now() - analysisStartedAt),
                ...config.getLabEntryAttribution()
            });
            writeStorageValue(
                config.getLabStorageKey('savedReaction'),
                JSON.stringify(reaction)
            );
            renderReactionResult(panel, reaction, state.selectedChemicals);
            panel.classList.remove('analysis-result-reveal');
            void panel.offsetWidth;
            panel.classList.add('analysis-result-reveal');

            const fumeStartsAt = performance.now() + (reaction.observation?.onset_seconds ?? 0) * 1000;
            const fumeEndsAt = fumeStartsAt + (reaction.observation?.duration_seconds ?? 15) * 1000;

            config.updateLabState({
                // Reaction effects do not have a quantitative product-volume model.
                measuredVolumeMl: null,
                isBubbling: false,
                solidSampleColor: reaction.equation.includes('NaCl(s)') &&
                    state.selectedChemicals.length === 2 &&
                    state.selectedChemicals.includes('Na') && state.selectedChemicals.includes('Cl2')
                    ? '#f5f3ea' : null,
                ...(reaction.solution_color ? { liquidColor: reaction.solution_color } : {}),
                precipitateColor: reaction.effect === 'precipitate'
                    ? reaction.precipitate_color || null
                    : null,
                precipitateStartedAtMs: reaction.effect === 'precipitate' ? performance.now() : 0,
                fumeColor: reaction.effect === 'fume' ? reaction.fume_color || null : null,
                fumeStartedAtMs: reaction.effect === 'fume' ? fumeStartsAt : 0,
                fumeEndsAtMs: reaction.effect === 'fume' ? fumeEndsAt : 0
            });
            removeStorageValue(pouredVolumeKey);
            syncPourControl();

            if (reaction.effect === 'explosion') {
                triggerThermalBlast();
            }
            else if (reaction.effect === 'bubble') {
                // Gas is a qualitative cue. The pair lookup does not calculate
                // gas volume, so it must not raise the liquid level.
                const onset = Math.round((reaction.observation?.onset_seconds ?? 0) * 1000);
                const duration = Math.round((reaction.observation?.duration_seconds ?? 15) * 1000);
                observationTimer = setTimeout(() => {
                    if (analysisRunId !== currentAnalysisRunId) return;
                    config.updateLabState({ isBubbling: true });
                    observationTimer = setTimeout(() => {
                        if (analysisRunId !== currentAnalysisRunId) return;
                        config.updateLabState({ isBubbling: false });
                        observationTimer = null;
                    }, duration);
                }, onset);
            }
            drawVesselAndFluid();

        } else {
            capture('reaction_analysis_failed', {
                stage: 'response',
                duration_ms: Math.round(performance.now() - analysisStartedAt)
            });
            renderReactionRetry(panel);
        }
    })
    .catch(() => {
        if (requestController.signal.aborted || analysisRunId !== currentAnalysisRunId) return;
        capture('reaction_analysis_failed', {
            stage: 'network_or_parse',
            duration_ms: Math.round(performance.now() - analysisStartedAt)
        });
        renderReactionRetry(panel);
    })
    .finally(() => {
        if (analysisRunId !== currentAnalysisRunId) return;
        activeAnalysisController = null;
        setAnalysisPending(false);
    });
}

document.addEventListener("DOMContentLoaded", () => {
    document.addEventListener('lab:burner-changed', () => {
        if (config.getLabState().selectedChemicals.length !== 2) return;
        activeAnalysisController?.abort();
        activeAnalysisController = null;
        currentAnalysisRunId += 1;
        setAnalysisPending(false);
        stopObservationTimer();
        cancelReactionEffects();
        const panel = document.getElementById('ai-response-content');
        if (panel) panel.innerHTML = getDefaultReactionInstruction();
    });
    const reactionDemo = config.getReactionDemoConfig();
    const chemicalsStorageKey = config.getLabStorageKey('savedChemicals');
    const liquidColorStorageKey = config.getLabStorageKey('savedLiquidColor');
    const reactionStorageKey = config.getLabStorageKey('savedReaction');
    const workbenchVesselKey = config.getLabStorageKey('savedWorkbenchVessel');
    const savedWorkbenchVessel = readStorageValue(workbenchVesselKey);
    const restoredWorkbenchVessel = config.parseSavedWorkbenchVessel(savedWorkbenchVessel);
    if (savedWorkbenchVessel && !restoredWorkbenchVessel) {
        removeStorageValue(workbenchVesselKey);
    }
    const glasswareStorageKey = config.getLabStorageKey('savedGlasswareType');
    const savedGlasswareType = readStorageValue(glasswareStorageKey);
    const restoredGlasswareType = config.parseSavedSourceGlassware(savedGlasswareType);
    if (savedGlasswareType && !restoredGlasswareType) {
        removeStorageValue(glasswareStorageKey);
    }
    if (restoredGlasswareType) {
        config.updateLabState({ glasswareType: restoredGlasswareType, apparatusSelected: true });
    }
    const storedChemicals = readStorageValue(chemicalsStorageKey);
    const savedChemicals = config.parseSavedChemicals(storedChemicals);
    const storedPouredMl = readStorageValue(pouredVolumeKey);
    const storedLiquidColor = readStorageValue(liquidColorStorageKey);
    const savedLiquidColor = isSupportedLiquidColor(storedLiquidColor)
        ? storedLiquidColor
        : null;
    if (storedLiquidColor && !savedLiquidColor) {
        removeStorageValue(liquidColorStorageKey);
    }
    if (storedChemicals !== null && savedChemicals === null) {
        removeStorageValue(chemicalsStorageKey);
    }
    const preparedChemicals = savedChemicals
        ?? reactionDemo?.selectedChemicals
        ?? [];
    const sodiumChlorineSetup = preparedChemicals.includes('Na') &&
        preparedChemicals.every(chemical => chemical === 'Na' || chemical === 'Cl2');
    const previousVessel = config.getLabState();
    const vesselType = restoredWorkbenchVessel || restoredGlasswareType || reactionDemo?.vessel
        || (previousVessel.apparatusSelected ? previousVessel.glasswareType || previousVessel.currentVessel : null)
        || (preparedChemicals.length ? (sodiumChlorineSetup ? 'beaker' : 'flask') : null);
    if (vesselType) {
        const standardVessel = ['flask', 'beaker', 'tube', 'cylinder'].includes(vesselType);
        config.updateLabState({
            currentVessel: standardVessel ? vesselType as config.LabState['currentVessel'] : previousVessel.currentVessel,
            glasswareType: standardVessel ? null : vesselType,
            apparatusSelected: true
        });
    }
    const measuredVesselType = measuredVessel();
    const restoredPouredMl = storedPouredMl && measuredVesselType && savedChemicals?.length
        && Number.isInteger(Number(storedPouredMl)) && Number(storedPouredMl) > 0
        && Number(storedPouredMl) <= scale[measuredVesselType].capacityMl
        ? Number(storedPouredMl) : null;
    if (storedPouredMl && restoredPouredMl === null) removeStorageValue(pouredVolumeKey);

    if (savedChemicals === null && reactionDemo) {
        writeStorageValue(
            chemicalsStorageKey,
            JSON.stringify(reactionDemo.selectedChemicals)
        );
        writeStorageValue(liquidColorStorageKey, reactionDemo.liquidColor);
    }

    if (preparedChemicals.length > 0) {
        config.updateLabState({
            selectedChemicals: preparedChemicals
        });

        const mixtureEl = document.getElementById('current-mixture');
        if (mixtureEl) {
            mixtureEl.innerText = preparedChemicals.join(' + ');
        }

        const vol = sodiumChlorineSetup ? 0 : restoredPouredMl !== null && measuredVesselType
            ? fillHeightForVolume(measuredVesselType, restoredPouredMl)
            : Math.min(preparedChemicals.length * 30, 210);
        config.updateLabState({
            targetLiquidVol: vol,
            currentLiquidVol: vol,
            measuredVolumeMl: sodiumChlorineSetup ? null : restoredPouredMl,
            solidSampleColor: sodiumChlorineSetup ? '#e09f25' : null
        });
    } else {
        const mixtureEl = document.getElementById('current-mixture');
        if (mixtureEl) {
            mixtureEl.innerText = "Empty Vessel";
        }
    }
    updateAnalysisAvailability();
    syncPourControl();

    const preparedLiquidColor = savedLiquidColor || reactionDemo?.liquidColor;
    if (preparedLiquidColor) {
        config.updateLabState({ liquidColor: preparedLiquidColor });
    }

    if (vesselType) {
        drawVesselAndFluid();
    }

    const panel = document.getElementById('ai-response-content');
    if (!panel) return;

    const savedData = readStorageValue(reactionStorageKey);
    const savedReaction = parseSavedReactionResult(savedData);
    if (savedReaction && !config.isSourceGlassware(config.getLabState().glasswareType)) {
        writeStorageValue(reactionStorageKey, JSON.stringify(savedReaction));
        panel.innerHTML = getDefaultReactionInstruction();
        if (savedReaction.equation.includes('NaCl(s)') &&
            preparedChemicals.length === 2 &&
            preparedChemicals.includes('Na') && preparedChemicals.includes('Cl2')) {
            config.updateLabState({ solidSampleColor: '#f5f3ea' });
            drawVesselAndFluid();
        }
        if (savedReaction.effect === 'precipitate') {
            config.updateLabState({
                precipitateColor: savedReaction.precipitate_color || null,
                precipitateStartedAtMs: 0
            });
            drawVesselAndFluid();
        }
        // Transient fumes end when the page is reopened. Only the final
        // description and solution color persist.
        config.updateLabState({ fumeColor: null, fumeStartedAtMs: 0, fumeEndsAtMs: 0 });
        if (savedReaction.solution_color) {
            config.updateLabState({ liquidColor: savedReaction.solution_color });
            drawVesselAndFluid();
        }
    } else {
        if (savedData !== null) {
            removeStorageValue(reactionStorageKey);
        }
        panel.innerHTML = reactionDemo && preparedChemicals.length > 0
            ? DEMO_REACTION_INSTRUCTION
            : getDefaultReactionInstruction();
    }
});
