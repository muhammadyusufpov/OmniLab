import * as config from '../configuration/config.js';
import * as ui from '../userInterface/ui.js';
import * as render from '../rendering/render.js';
import * as interactions from '../interactions/interactions.js';
import { setupTwoVessels } from '../interactions/twoVessels.js';
import * as firstExperiment from '../firstExperiment/firstExperiment.js';
import { capture } from '../analytics/analytics.js';
import { settleLiquid } from '../rendering/liquidMotion.js';
import { bindApparatusTools, updateApparatus, positionStandControls } from '../apparatus/apparatus.js';
import { bindBurnerControls } from '../apparatus/burnerControls.js';
import { liquidGlassware } from '../rendering/glassware.js';
import { advanceWaterHeating, burnerHeatFactor, getCondenserSupply } from '../physics/waterHeating.js';
import { removeStorageValue, writeStorageValue } from '../storage/storage.js';
import { canConnect } from '../apparatus/compatibility.js';
import { standSelectionPatch } from '../apparatus/stand.js';

declare global {
    interface Window {
        chemicalDataUrl?: string;
        chemicalInventoryUrl?: string;
        chemicalInventorySignInUrl?: string;
        staticBaseUrl?: string;
        toggleCustomPopover: typeof ui.toggleCustomPopover;
        selectVessel: typeof ui.selectVessel;
        selectGlassware: (type: string) => void;
        toggleTheme: typeof ui.toggleTheme;
        resetLaboratory: typeof interactions.resetLaboratory;
        fireAIAnalysis: typeof interactions.fireAIAnalysis;
        allowDrop: typeof interactions.allowDrop;
        drop: typeof interactions.drop;
        omnilabGetWorkbenchVessel: () => string | null;
        omnilabIsBurnerActive: () => boolean;
        omnilabBurnerHeatFactor: () => number;
        omnilabBurnerHighHeat: () => boolean;
        omnilabHasActiveExperiment: () => boolean;
        omnilabMarkLabDirty?: () => void;
        omnilabMarkLabSaved?: () => void;
        omnilabPhysicalView?: {type: string; fraction: number; phase?: string} | null;
        omnilabCondenser: {
            getSupply: () => {availableG: number; collectedG: number};
            collect: (massG: number) => boolean;
        };
    }
}

window.omnilabGetWorkbenchVessel = (): string | null => {
    const state = config.getLabState();
    return state.apparatusSelected ? state.glasswareType || state.currentVessel : null;
};
window.omnilabIsBurnerActive = (): boolean => burnerHeatFactor(config.getLabState()) > 0;
window.omnilabBurnerHeatFactor = (): number => burnerHeatFactor(config.getLabState());
window.omnilabBurnerHighHeat = (): boolean => {
    const state = config.getLabState();
    return burnerHeatFactor(state) > 0 && state.burnerGasLevel === 'high' && state.burnerAirSetting === 'open';
};
window.omnilabHasActiveExperiment = (): boolean => {
    const state = config.getLabState();
    if (state.selectedChemicals.length > 0 || window.omnilabPhysicalView
        || state.waterVaporizedFraction > 0 || state.waterCondensateG > 0) return true;
    const read = (key: string): any => {
        try { return JSON.parse(window.omnilabLabStorage.getItem(key) || 'null'); }
        catch { return null; }
    };
    const vessels = read(config.getLabStorageKey('twoVessels'));
    if (vessels?.second && Object.values(vessels.second).some(amount => typeof amount === 'number' && amount > 0)) return true;
    if (read('measuredGlassware:v1')?.actions?.length > 0) return true;
    const manual = read('manualGlassware:v1');
    if (manual?.step > 0 || manual?.grindStrokes > 0) return true;
    if (read('physicalTools:v1')?.result) return true;
    const experimental = read('experimentalApparatus:v1');
    if (experimental?.results && Object.keys(experimental.results).length > 0) return true;
    return false;
};

document.addEventListener("DOMContentLoaded", function(): void {
    setupTwoVessels();
    capture('lab_viewed', { route: window.location.pathname });
    const reactionDemo = config.getReactionDemoConfig();
    if (reactionDemo) {
        config.updateLabState({ apparatusSelected: true });
        const visitSource = config.getVisitSource();
        capture('reaction_demo_entered', {
            demo_version: reactionDemo.version,
            chemical_count: reactionDemo.selectedChemicals.length,
            vessel: reactionDemo.vessel,
            ...(visitSource ? { visit_source: visitSource } : {})
        });
    }
    ui.resizeCanvas();
    if (config.canvas?.parentElement) new ResizeObserver(ui.resizeCanvas).observe(config.canvas.parentElement);
    requestAnimationFrame(engineLoop);
    interactions.setupCanvasDrag();
    ui.setupSearchFunction();
    firstExperiment.initializeFirstExperiment();

    const burnerOpt = document.getElementById('opt-burner');
    if (burnerOpt) {
        burnerOpt.addEventListener('click', () => ui.selectVessel('burner'));
    }
    bindApparatusTools();
    bindBurnerControls();

    const jsonUrl: string = window.chemicalDataUrl || "/static/js/chemicaldata.json";

    fetch(jsonUrl) 
        .then((response: Response) => {
            if (!response.ok) throw new Error("File Not Found! Status: " + response.status);
            return response.json();
        })
        .then((data: any) => {
            config.updateLabState({ chemicalDatabase: data });
            ui.buildChemicalMenu((name: string, color: string) => {
                const before = config.getLabState().selectedChemicals.length;
                interactions.addChemicalToLab(name, color);
                if (config.getLabState().selectedChemicals.length > before) firstExperiment.advanceFirstExperimentGuide();
            });
            firstExperiment.syncFirstExperimentGuide();
        })
        .catch((error: any) => console.error("Error loading json:", error));

    if (config.canvas) {
        config.canvas.addEventListener('dragover', interactions.allowDrop as EventListener);
        config.canvas.addEventListener('drop', interactions.drop as EventListener);
    }

    const chemBtn = document.getElementById('trigger-chemicals');
    const appBtn = document.getElementById('trigger-apparatus');
    const themeBtn = document.getElementById('trigger-theme');
    const chemicalPanel = document.getElementById('sub-panel-chemicals');
    chemicalPanel?.addEventListener('click', (event) => event.stopPropagation());
    chemicalPanel?.querySelector<HTMLButtonElement>('.lab-catalog-close')?.addEventListener('click', () => {
        ui.closeAllPopovers();
        chemBtn?.focus();
    });
    document.getElementById('lab-catalog-backdrop')?.addEventListener('click', () => {
        ui.closeAllPopovers();
        chemBtn?.focus();
    });
    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || (chemicalPanel as HTMLElement | null)?.style.display !== 'block') return;
        ui.closeAllPopovers();
        chemBtn?.focus();
    });
    const resetBtn = document.getElementById('btn-reset-lab');
    const analyzeBtn = document.getElementById('btn-fire-analysis');
    const workspace = document.getElementById('lab-workspace');
    const analysisResize = document.getElementById('analysis-resize-handle');
    const hideAnalysisBtn = document.getElementById('btn-hide-analysis') as HTMLButtonElement | null;
    const showAnalysisBtn = document.getElementById('btn-show-analysis') as HTMLButtonElement | null;
    const resultTab = document.getElementById('analysis-tab-result') as HTMLButtonElement | null;
    const chatTab = document.getElementById('analysis-tab-chat') as HTMLButtonElement | null;
    const resultView = document.getElementById('analysis-view-result');
    const resultContent = document.getElementById('ai-response-content');
    document.addEventListener('click', (event) => {
        const target = event.target;
        if (!(target instanceof Element) || !target.closest('[data-prepare-sodium-chlorine], [data-first-experiment]')) return;
        // Prepare the same setup in the open lab. Analysis starts only on its button.
        interactions.resetLaboratory();
        ui.selectVessel('beaker');
        interactions.addChemicalToLab('Na', '#e09f25');
        interactions.addChemicalToLab('Cl2', '#89a83b');
    });
    const resultPanel = document.querySelector('#analysis-view-result .response-container');
    const resultModal = document.getElementById('analysis-result-modal');
    const resultModalContent = document.getElementById('analysis-result-modal-content');
    const resultBackdrop = document.getElementById('analysis-result-backdrop');
    const expandResultBtn = document.getElementById('btn-expand-result') as HTMLButtonElement | null;
    const closeResultBtn = document.getElementById('btn-close-result') as HTMLButtonElement | null;
    // Only a rendered reaction result can be expanded. Instructions, loading,
    // and error messages stay in the panel.
    function syncResultExpand(): void {
        if (expandResultBtn) expandResultBtn.hidden = !resultContent?.querySelector('.reaction-equation');
    }
    if (resultContent) {
        new MutationObserver(syncResultExpand).observe(resultContent, { childList: true, subtree: true });
    }
    syncResultExpand();
    function closeResultModal(): void {
        if (!resultModal || resultModal.hidden) return;
        if (resultContent && resultPanel) resultPanel.appendChild(resultContent);
        resultModal.hidden = true;
        if (resultBackdrop) resultBackdrop.hidden = true;
        document.body.style.overflow = '';
        expandResultBtn?.focus();
    }
    expandResultBtn?.addEventListener('click', () => {
        if (!resultModal || !resultModalContent || !resultContent) return;
        ui.closeAllPopovers();
        resultModalContent.appendChild(resultContent);
        resultModal.hidden = false;
        if (resultBackdrop) resultBackdrop.hidden = false;
        document.body.style.overflow = 'hidden';
        closeResultBtn?.focus();
    });
    closeResultBtn?.addEventListener('click', closeResultModal);
    resultBackdrop?.addEventListener('click', closeResultModal);
    document.addEventListener('keydown', (event) => {
        if (!resultModal || resultModal.hidden) return;
        if (event.key === 'Escape') closeResultModal();
        if (event.key !== 'Tab' || !closeResultBtn) return;
        const focusable = Array.from(resultModal.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'));
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });
    const chatView = document.getElementById('analysis-view-chat');
    const chatPreview = document.getElementById('chat-composer-preview');
    const chatModal = document.getElementById('chat-expanded-modal') as HTMLDialogElement | null;
    const chatModalContent = document.getElementById('chat-expanded-content');
    const expandChatBtn = document.getElementById('btn-expand-chat') as HTMLButtonElement | null;
    const closeChatModalBtn = document.getElementById('btn-close-chat-modal') as HTMLButtonElement | null;
    function closeChatModal(): void { chatModal?.close(); }
    expandChatBtn?.addEventListener('click', () => {
        if (!chatModal || !chatModalContent || !chatPreview) return;
        ui.closeAllPopovers();
        closeChatPickers();
        chatModalContent.appendChild(chatPreview);
        chatModal.showModal();
        closeChatModalBtn?.focus();
    });
    closeChatModalBtn?.addEventListener('click', closeChatModal);
    chatModal?.addEventListener('click', (event) => {
        if (event.target === chatModal) closeChatModal();
    });
    chatModal?.addEventListener('close', () => {
        if (chatView && chatPreview) chatView.appendChild(chatPreview);
        closeChatPickers();
        expandChatBtn?.focus();
    });
    const chatForm = document.getElementById('chat-preview-form') as HTMLFormElement | null;
    const chatInput = document.getElementById('chat-preview-input') as HTMLTextAreaElement | null;
    const chatSend = document.getElementById('chat-preview-send') as HTMLButtonElement | null;
    const chatModel = document.getElementById('chat-model-select') as HTMLSelectElement | null;
    const chatVersion = document.getElementById('chat-version-select') as HTMLSelectElement | null;
    const modelPicker = document.getElementById('chat-model-picker');
    const versionPicker = document.getElementById('chat-version-picker');
    const chatOutput = document.getElementById('chat-preview-output');
    function syncChatExpand(): void {
        // Model availability errors and the pending reply are not a chat yet.
        if (expandChatBtn) expandChatBtn.hidden = !chatOutput?.querySelector('.chat-preview-question');
    }
    if (chatOutput) {
        new MutationObserver(syncChatExpand).observe(chatOutput, { childList: true, subtree: true });
    }
    syncChatExpand();
    const availableVersions: Record<string, Array<{ id: string; label: string; provider: string }>> = { Qwen: [], "OpenAI OSS": [], DeepSeek: [] };
    let sendingChat = false;
    let chatHistory: Array<{ role: 'user' | 'assistant'; content: string }> = [];
    let historyModel = '';

    let modelsError = '';
    const chatStorageKey = 'omnilab.lab.chat.v1';
    const chatUser = workspace?.dataset.authenticated === 'true' ? workspace.dataset.chatUser : '';
    const isReload = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'reload';
    let restoredModel = '';
    function clearStoredChat(): void {
        try { sessionStorage.removeItem(chatStorageKey); } catch (_) { /* Storage may be blocked. */ }
    }
    function storeChat(): void {
        if (!chatUser || !chatOutput || !chatHistory.length) return;
        const messages = Array.from(chatOutput.children).map((element) => ({
            content: element.textContent,
            className: element.className
        })).filter((message) => ['chat-preview-question', 'chat-preview-response'].includes(message.className));
        try { sessionStorage.setItem(chatStorageKey, JSON.stringify({ user: chatUser, model: historyModel, history: chatHistory, messages })); }
        catch (_) { /* Chat still works if storage is unavailable. */ }
    }
    function restoreChat(): void {
        if (!chatUser || !isReload) { clearStoredChat(); return; }
        try {
            const saved = JSON.parse(sessionStorage.getItem(chatStorageKey) || 'null');
            if (saved?.user !== chatUser || !Array.isArray(saved.history) || !Array.isArray(saved.messages)) {
                clearStoredChat();
                return;
            }
            chatHistory = saved.history.filter((item: { role?: string; content?: unknown }) =>
                ['user', 'assistant'].includes(item?.role || '') && typeof item.content === 'string'
            ).slice(-8);
            historyModel = typeof saved.model === 'string' ? saved.model : '';
            restoredModel = historyModel;
            for (const message of saved.messages) {
                if (typeof message?.content === 'string' && message.content.length <= 4000 &&
                    ['chat-preview-question', 'chat-preview-response'].includes(message.className)) {
                    showChatMessage(message.content, message.className);
                }
            }
        } catch (_) { clearStoredChat(); }
    }
    restoreChat();
    window.addEventListener('pageshow', (event: PageTransitionEvent) => {
        if (!event.persisted) return;
        chatHistory = [];
        historyModel = '';
        restoredModel = '';
        chatOutput?.replaceChildren();
        clearStoredChat();
    });
    function modelDisplayName(modelId: string): string {
        for (const versions of Object.values(availableVersions)) {
            const entry = versions.find((version) => version.id === modelId);
            if (entry) return entry.label;
        }
        return modelId;
    }
    function syncChatVersions(): void {
        if (!chatModel || !chatVersion) return;
        const versions = availableVersions[chatModel.value] || [];
        chatVersion.replaceChildren(...(versions.length
            ? versions.map((version) => new Option(version.label, version.id))
            : [new Option(modelsError || 'Loading models…', '')]));
        chatVersion.disabled = !versions.length;
        renderChatPickers();
        syncChatSend();
    }

    const modelLogos: Record<string, string> = { DeepSeek: 'deepseek.svg', Qwen: 'qwen.png', 'OpenAI OSS': 'openai.svg' };
    function setFamilyLogo(icon: HTMLElement, family: string): void {
        const logo = modelLogos[family];
        if (!logo) return;
        const root = modelPicker?.dataset.logoRoot || '/static/images/chat-models/';
        const image = document.createElement('img');
        image.className = `chat-model-logo${family === 'OpenAI OSS' ? ' chat-model-logo-openai' : ''}`;
        image.src = `${root}${logo}`;
        image.alt = '';
        icon.append(image);
    }
    function closeChatPickers(): void {
        for (const picker of [modelPicker, versionPicker]) {
            const trigger = picker?.querySelector<HTMLButtonElement>('.chat-picker-trigger');
            const menu = picker?.querySelector<HTMLElement>('.chat-picker-menu');
            if (trigger && menu) { trigger.setAttribute('aria-expanded', 'false'); menu.hidden = true; }
        }
    }

    function renderChatPicker(picker: HTMLElement | null, select: HTMLSelectElement | null, family: boolean): void {
        const trigger = picker?.querySelector<HTMLButtonElement>('.chat-picker-trigger');
        const menu = picker?.querySelector<HTMLElement>('.chat-picker-menu');
        if (!trigger || !menu || !select) return;
        trigger.disabled = select.disabled;
        trigger.replaceChildren();
        const glyph = document.createElement('span');
        glyph.className = 'chat-picker-icon';
        glyph.setAttribute('aria-hidden', 'true');
        if (family) setFamilyLogo(glyph, select.value);
        else glyph.innerHTML = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M7 13c0-1.7-2-2.3-2-5a5 5 0 0 1 10 0c0 2.7-2 3.3-2 5M7 13h6m-5 2h4m-3 2h2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        const name = document.createElement('span');
        name.className = 'chat-picker-name';
        name.textContent = select.selectedOptions[0]?.textContent || select.value;
        const chevron = document.createElement('span');
        chevron.className = 'chat-picker-chevron';
        chevron.setAttribute('aria-hidden', 'true');
        chevron.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m5 6 3-3 3 3M5 10l3 3 3-3"/></svg>';
        trigger.append(glyph, name);
        if (!family) trigger.append(chevron);
        menu.replaceChildren(...Array.from(select.options).map((option) => {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'chat-picker-option';
            item.disabled = option.disabled;
            item.setAttribute('role', 'option');
            item.setAttribute('aria-selected', String(option.value === select.value));
            if (option.disabled) item.setAttribute('aria-label', `${option.textContent} unavailable`);
            const itemIcon = document.createElement('span');
            itemIcon.className = 'chat-picker-icon';
            itemIcon.setAttribute('aria-hidden', 'true');
            if (family) setFamilyLogo(itemIcon, option.value);
            else itemIcon.innerHTML = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M7 13c0-1.7-2-2.3-2-5a5 5 0 0 1 10 0c0 2.7-2 3.3-2 5M7 13h6m-5 2h4m-3 2h2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
            const label = document.createElement('span');
            label.textContent = option.textContent;
            if (family) item.append(itemIcon);
            item.append(label);
            if (option.disabled) {
                const lock = document.createElement('span');
                lock.className = 'chat-picker-lock';
                lock.setAttribute('aria-hidden', 'true');
                lock.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="7" width="10" height="8" rx="1.5"/><path d="M5 7V5a3 3 0 0 1 6 0v2"/></svg>';
                item.append(lock);
            }
            if (option.value === select.value) {
                const check = document.createElement('span');
                check.className = 'chat-picker-check';
                check.setAttribute('aria-hidden', 'true');
                check.textContent = '✓';
                item.append(check);
            }
            item.addEventListener('click', () => {
                select.value = option.value;
                select.dispatchEvent(new Event('change', { bubbles: true }));
                renderChatPicker(picker, select, family);
                closeChatPickers();
                trigger.focus();
            });
            return item;
        }));
    }

    function renderChatPickers(): void {
        renderChatPicker(modelPicker, chatModel, true);
        renderChatPicker(versionPicker, chatVersion, false);
    }

    for (const picker of [modelPicker, versionPicker]) {
        const trigger = picker?.querySelector<HTMLButtonElement>('.chat-picker-trigger');
        const menu = picker?.querySelector<HTMLElement>('.chat-picker-menu');
        trigger?.addEventListener('click', () => {
            const open = !!menu?.hidden;
            closeChatPickers();
            if (menu && open) { menu.hidden = false; trigger.setAttribute('aria-expanded', 'true'); }
        });
        trigger?.addEventListener('keydown', (event: KeyboardEvent) => {
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
            event.preventDefault();
            trigger.click();
            menu?.querySelector<HTMLButtonElement>('.chat-picker-option')?.focus();
        });
        menu?.addEventListener('keydown', (event: KeyboardEvent) => {
            const items = Array.from(menu.querySelectorAll<HTMLButtonElement>('.chat-picker-option'));
            const index = items.indexOf(document.activeElement as HTMLButtonElement);
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
            }
            if (event.key === 'Escape') { closeChatPickers(); trigger?.focus(); }
        });
    }
    document.addEventListener('pointerdown', (event: PointerEvent) => {
        if (!modelPicker?.contains(event.target as Node) && !versionPicker?.contains(event.target as Node)) closeChatPickers();
    });

    function syncChatSend(): void {
        if (chatInput && chatSend) chatSend.disabled = sendingChat || !chatInput.value.trim() || !chatVersion?.value;
    }

    function showChatMessage(content: string, className: string): HTMLElement | null {
        if (!chatOutput) return null;
        const element = document.createElement(className === 'chat-preview-question' ? 'div' : 'p');
        element.className = className;
        element.textContent = content;
        chatOutput.append(element);
        chatOutput.scrollTop = chatOutput.scrollHeight;
        return element;
    }

    async function loadChatModels(): Promise<void> {
        try {
            const response = await fetch('/api/chat/models/', { credentials: 'same-origin' });
            const result = await response.json();
            if (!response.ok) throw new Error(result.message || 'Models are unavailable.');
            for (const family of ['Qwen', 'OpenAI OSS', 'DeepSeek']) {
                availableVersions[family] = Array.isArray(result.models?.[family]) ? result.models[family] : [];
            }
            if (chatModel) Array.from(chatModel.options).forEach((option) => {
                option.disabled = !availableVersions[option.value]?.length;
            });
            modelsError = 'No active models available';
            if (chatModel && !availableVersions[chatModel.value]?.length) {
                chatModel.value = ['OpenAI OSS', 'Qwen', 'DeepSeek'].find((family) => availableVersions[family].length) || 'OpenAI OSS';
            }
            syncChatVersions();
            if (restoredModel && chatModel && chatVersion) {
                const family = Object.keys(availableVersions).find((name) => availableVersions[name].some((entry) => entry.id === restoredModel));
                if (family) {
                    chatModel.value = family;
                    syncChatVersions();
                    chatVersion.value = restoredModel;
                    renderChatPickers();
                }
                restoredModel = '';
            }
            if (!Object.values(availableVersions).some((versions) => versions.length)) {
                showChatMessage('No chat models are available yet.', 'chat-preview-response');
            }
        } catch (error) {
            modelsError = error instanceof Error && error.message === 'Chat is not configured yet.'
                ? 'Chat setup required'
                : 'Models unavailable';
            syncChatVersions();
            showChatMessage(error instanceof Error ? error.message : 'Models are unavailable.', 'chat-preview-response');
        }
    }

    async function sendChatQuestion(): Promise<void> {
        if (!chatInput || !chatOutput || !chatVersion?.value || sendingChat) return;
        const question = chatInput.value.trim();
        if (!question) return;
        const model = chatVersion.value;
        if (historyModel !== model) { chatHistory = []; chatOutput.replaceChildren(); historyModel = model; clearStoredChat(); }
        sendingChat = true;
        syncChatSend();
        const pending = showChatMessage('Thinking…', 'chat-preview-response');
        try {
            const csrfToken = (): string => {
                const pageToken = document.querySelector<HTMLInputElement>('input[name="csrfmiddlewaretoken"]')?.value;
                if (pageToken) return pageToken;
                const cookie = document.cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith('csrftoken='));
                return cookie ? decodeURIComponent(cookie.slice('csrftoken='.length)) : '';
            };
            const requestAnswer = async (selectedModel: string): Promise<{ response: Response; result: any }> => {
                const send = (token: string) => fetch('/api/chat/', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json', 'X-CSRFToken': token },
                    body: JSON.stringify({ model: selectedModel, question, history: chatHistory.slice(-8), result_token: interactions.getCurrentChatResultToken() })
                });
                let response = await send(csrfToken());
                if (response.status === 403) {
                    const page = await fetch('/lab/', { credentials: 'same-origin', cache: 'no-store' });
                    const html = page.ok ? await page.text() : '';
                    const freshToken = new DOMParser().parseFromString(html, 'text/html')
                        .querySelector<HTMLInputElement>('input[name="csrfmiddlewaretoken"]')?.value;
                    response = await send(freshToken || csrfToken());
                }
                if (response.status === 403) throw new Error('Chat could not verify this session. Refresh the page and try again.');
                if (!response.headers.get('content-type')?.includes('application/json')) {
                    throw new Error('Chat is temporarily unavailable. Please try again soon.');
                }
                const result = await response.json().catch(() => { throw new Error('Chat is temporarily unavailable. Please try again soon.'); });
                return { response, result };
            };
            let { response, result } = await requestAnswer(model);
            let fallbackUsed = false;
            if (response.status === 429 && result.error_code === 'provider_rate_limited' && result.fallback_model) {
                const approved = window.confirm(`${modelDisplayName(model)} is busy. Try ${modelDisplayName(result.fallback_model)} instead?`);
                if (!approved) {
                    if (pending) pending.textContent = 'Model switch cancelled. Your question was not sent again.';
                    return;
                }
                ({ response, result } = await requestAnswer(result.fallback_model));
                fallbackUsed = response.ok;
            }
            if (!response.ok) throw new Error(result.message || 'Chat is unavailable.');
            pending?.remove();
            showChatMessage(question, 'chat-preview-question');
            if (fallbackUsed) {
                const family = Object.keys(availableVersions).find((name) => availableVersions[name].some((entry) => entry.id === result.model));
                if (family && chatModel && chatVersion) {
                    chatModel.value = family;
                    syncChatVersions();
                    chatVersion.value = result.model;
                    renderChatPickers();
                }
                historyModel = result.model;
                showChatMessage(`Switched to ${modelDisplayName(result.model)}.`, 'chat-preview-response');
            }
            showChatMessage(result.answer, 'chat-preview-response');
            chatHistory.push({ role: 'user', content: question }, { role: 'assistant', content: result.answer.slice(0, 4000) });
            chatHistory = chatHistory.slice(-8);
            storeChat();
            chatInput.value = '';
            chatInput.focus();
        } catch (error) {
            if (pending) pending.textContent = error instanceof Error ? error.message : 'Chat is unavailable.';
        } finally {
            sendingChat = false;
            syncChatSend();
        }
    }

    chatModel?.addEventListener('change', syncChatVersions);
    chatInput?.addEventListener('input', syncChatSend);
    chatInput?.addEventListener('keydown', (event: KeyboardEvent) => {
        if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
        event.preventDefault();
        void sendChatQuestion();
    });
    chatForm?.addEventListener('submit', (event: SubmitEvent) => {
        event.preventDefault();
        void sendChatQuestion();
    });
    syncChatVersions();
    syncChatSend();
    void loadChatModels();

    function showAnalysisView(view: 'result' | 'chat'): void {
        if (!resultTab || !chatTab || !resultView || !chatView) return;
        const showResult = view === 'result';
        resultView.hidden = !showResult;
        chatView.hidden = showResult;
        document.getElementById('reaction-analysis')?.classList.toggle('is-chat-view', !showResult);
        resultTab.classList.toggle('is-active', showResult);
        chatTab.classList.toggle('is-active', !showResult);
        resultTab.setAttribute('aria-selected', String(showResult));
        chatTab.setAttribute('aria-selected', String(!showResult));
        resultTab.tabIndex = showResult ? 0 : -1;
        chatTab.tabIndex = showResult ? -1 : 0;
    }

    resultTab?.addEventListener('click', () => showAnalysisView('result'));
    chatTab?.addEventListener('click', () => showAnalysisView('chat'));
    for (const tab of [resultTab, chatTab]) {
        tab?.addEventListener('keydown', (event: KeyboardEvent) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            const nextView = tab === resultTab ? 'chat' : 'result';
            showAnalysisView(nextView);
            (nextView === 'result' ? resultTab : chatTab)?.focus();
        });
    }

    function setAnalysisCollapsed(collapsed: boolean, moveFocus = true): void {
        if (!workspace || !hideAnalysisBtn || !showAnalysisBtn) return;
        workspace.classList.toggle('is-analysis-collapsed', collapsed);
        hideAnalysisBtn.setAttribute('aria-expanded', String(!collapsed));
        showAnalysisBtn.setAttribute('aria-expanded', String(!collapsed));
        showAnalysisBtn.hidden = !collapsed;
        requestAnimationFrame(() => {
            ui.resizeCanvas();
            if (moveFocus) (collapsed ? showAnalysisBtn : hideAnalysisBtn).focus();
        });
    }

    hideAnalysisBtn?.addEventListener('click', () => setAnalysisCollapsed(true));
    showAnalysisBtn?.addEventListener('click', () => setAnalysisCollapsed(false));
    if (workspace?.dataset.authenticated === 'true') setAnalysisCollapsed(true, false);
    document.getElementById('reaction-analysis')?.addEventListener('transitionend', (event) => {
        if (event.propertyName === 'flex-basis') ui.resizeCanvas();
    });

    if (workspace && analysisResize) {
        const sidebar = document.getElementById('reaction-analysis');
        const canvas = config.canvas;
        const widthBounds = (): [number, number] => {
            const total = workspace.getBoundingClientRect().width;
            return [320, Math.max(320, Math.min(620, total * .5, total - 420))];
        };
        const setWidth = (requested: number): void => {
            const [min, max] = widthBounds();
            const width = Math.round(Math.max(min, Math.min(max, requested)));
            workspace.style.setProperty('--analysis-width', `${width}px`);
            analysisResize.setAttribute('aria-valuenow', String(width));
            analysisResize.setAttribute('aria-valuemax', String(Math.round(max)));
            requestAnimationFrame(ui.resizeCanvas);
        };
        if (sidebar) {
            const initialWidth = workspace.classList.contains('is-analysis-collapsed')
                ? workspace.getBoundingClientRect().width / 3
                : sidebar.getBoundingClientRect().width;
            setWidth(initialWidth);
        }
        analysisResize.addEventListener('pointerdown', (event: PointerEvent) => {
            if (window.matchMedia('(max-width: 991.98px)').matches || !sidebar) return;
            event.preventDefault();
            if (canvas && !canvas.dataset.expandedAnchorWidth) {
                canvas.dataset.expandedAnchorWidth = String(canvas.width);
            }
            const startX = event.clientX;
            const startWidth = sidebar.getBoundingClientRect().width;
            workspace.classList.add('is-resizing');
            analysisResize.setPointerCapture(event.pointerId);
            const move = (motion: PointerEvent): void => setWidth(startWidth + startX - motion.clientX);
            const end = (): void => {
                workspace.classList.remove('is-resizing');
                analysisResize.removeEventListener('pointermove', move);
                analysisResize.removeEventListener('pointerup', end);
                analysisResize.removeEventListener('pointercancel', end);
                analysisResize.removeEventListener('lostpointercapture', end);
            };
            analysisResize.addEventListener('pointermove', move);
            analysisResize.addEventListener('pointerup', end);
            analysisResize.addEventListener('pointercancel', end);
            analysisResize.addEventListener('lostpointercapture', end);
        });
        analysisResize.addEventListener('keydown', (event: KeyboardEvent) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            if (canvas && !canvas.dataset.expandedAnchorWidth) {
                canvas.dataset.expandedAnchorWidth = String(canvas.width);
            }
            setWidth((sidebar?.getBoundingClientRect().width || 320) + (event.key === 'ArrowLeft' ? 20 : -20));
        });
        window.addEventListener('resize', () => {
            if (workspace.style.getPropertyValue('--analysis-width') && sidebar) {
                const currentWidth = workspace.classList.contains('is-analysis-collapsed')
                    ? parseFloat(workspace.style.getPropertyValue('--analysis-width'))
                    : sidebar.getBoundingClientRect().width;
                setWidth(currentWidth);
            }
            requestAnimationFrame(() => {
                if (!canvas) return;
                if (workspace.classList.contains('is-analysis-collapsed')) {
                    delete canvas.dataset.expandedAnchorWidth;
                } else {
                    canvas.dataset.expandedAnchorWidth = String(canvas.width);
                }
            });
        });
    }

    if (chemBtn) chemBtn.addEventListener('click', (e: MouseEvent) => {
        ui.toggleCustomPopover(e, 'chemicals');
        firstExperiment.syncFirstExperimentGuide();
    });
    if (appBtn) appBtn.addEventListener('click', (e: MouseEvent) => {
        ui.toggleCustomPopover(e, 'apparatus');
        firstExperiment.syncFirstExperimentGuide();
    });
    if (themeBtn) themeBtn.addEventListener('click', ui.toggleTheme);
    if (resetBtn) resetBtn.addEventListener('click', () => {
        interactions.resetLaboratory();
        firstExperiment.advanceFirstExperimentGuide();
    });
    if (analyzeBtn) analyzeBtn.addEventListener('click', interactions.fireAIAnalysis);

    const beakerOpt = document.getElementById('opt-beaker');
    const tubeOpt = document.getElementById('opt-tube');
    const flaskOpt = document.getElementById('opt-flask');
    const cylinderOpt = document.getElementById('opt-cylinder');

    if (beakerOpt) beakerOpt.addEventListener('click', () => {
        ui.selectVessel('beaker');
        firstExperiment.advanceFirstExperimentGuide();
    });
    if (tubeOpt) tubeOpt.addEventListener('click', () => {
        ui.selectVessel('tube');
        firstExperiment.syncFirstExperimentGuide();
    });
    if (flaskOpt) flaskOpt.addEventListener('click', () => {
        ui.selectVessel('flask');
        firstExperiment.syncFirstExperimentGuide();
    });
    if (cylinderOpt) cylinderOpt.addEventListener('click', () => {
        ui.selectVessel('cylinder');
        firstExperiment.syncFirstExperimentGuide();
    });

    document.addEventListener('click', ui.closeAllPopovers);
    window.addEventListener('resize', ui.resizeCanvas);
});

let lastFrameTime = 0;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function engineLoop(now: number): void {
    const state = config.getLabState();
    const elapsed = lastFrameTime ? Math.min(now - lastFrameTime, 50) / 1000 : 1 / 60;
    lastFrameTime = now;
    config.updateLabState(advanceWaterHeating(state, elapsed));

    if (state.filterProgress > 0) {
        updateApparatus(now, elapsed);
    } else if (state.currentLiquidVol < state.targetLiquidVol) {
        const nextVolume = reducedMotion.matches
            ? state.targetLiquidVol
            : Math.min(state.targetLiquidVol, state.currentLiquidVol + 240 * elapsed);
        config.updateLabState({
            currentLiquidVol: nextVolume,
            streamActive: nextVolume < state.targetLiquidVol,
            waveTime: state.waveTime + (reducedMotion.matches ? 0 : 8 * elapsed)
        });
    } else {
        config.updateLabState({
            streamActive: false,
            currentLiquidVol: state.currentLiquidVol > state.targetLiquidVol
                ? Math.max(state.targetLiquidVol, state.currentLiquidVol - 240 * elapsed)
                : state.currentLiquidVol,
            waveTime: state.currentLiquidVol > 0 && !reducedMotion.matches
                ? state.waveTime + 2 * elapsed
                : state.waveTime
        });
    }
    if (reducedMotion.matches) {
        if (state.liquidTilt || state.liquidTiltVelocity || state.liquidRipple || state.liquidRippleVelocity) {
            config.updateLabState({ liquidTilt: 0, liquidTiltVelocity: 0, liquidRipple: 0, liquidRippleVelocity: 0 });
        }
    } else if (state.currentLiquidVol > 0) {
        config.updateLabState(settleLiquid(config.getLabState(), elapsed, state.currentVessel));
    }
    if (state.filterProgress === 0) updateApparatus(now, elapsed);
    render.drawVesselAndFluid();
    positionLidControls();
    positionStandControls();
    requestAnimationFrame(engineLoop);
}

const lidControls = document.getElementById('lab-lid-controls');
const lidTrigger = document.getElementById('lab-lid-trigger') as HTMLButtonElement | null;
const lidMenu = document.getElementById('lab-lid-menu');
const cappedGlassware = new Set(['Reagent Bottle', 'Sample Vial', 'Crucible', 'Desiccator']);
let lidPointerNearby = false;
function positionLidControls(): void {
    if (!lidControls || !config.canvas || !lidTrigger || !lidMenu) return;
    const state = config.getLabState();
    const type = state.glasswareType || '';
    lidControls.hidden = !cappedGlassware.has(type);
    if (lidControls.hidden) { lidMenu.hidden = true; lidTrigger.setAttribute('aria-expanded', 'false'); lidControls.classList.remove('is-near-lid'); return; }
    const scale = Math.min(1.35, Math.max(.8, config.canvas.width / 660));
    const lidY = type === 'Crucible' ? -10 : type === 'Desiccator' ? -63 : -90;
    lidControls.style.left = `${config.vesselCenterX() + 56 * scale}px`;
    lidControls.style.top = `${config.canvas.height / 2 + 50 + state.vesselOffsetY + lidY * scale}px`;
    lidTrigger.setAttribute('aria-label', `${type} lid controls`);
    lidControls.classList.toggle('is-near-lid', lidPointerNearby || !lidMenu.hidden);
    const open = Boolean((window as Window & {omnilabLidOpen?: Record<string, boolean>}).omnilabLidOpen?.[type]);
    lidMenu.querySelectorAll<HTMLButtonElement>('button[data-lid-action]').forEach(button => {
        button.setAttribute('aria-pressed', String((button.dataset.lidAction === 'open') === open));
    });
}
config.canvas?.addEventListener('pointermove', event => {
    const canvas = config.canvas;
    if (!canvas || !lidControls || lidControls.hidden) return;
    const canvasRect = canvas.getBoundingClientRect();
    const scale = Math.min(1.35, Math.max(.8, canvas.width / 660));
    const state = config.getLabState();
    const lidY = state.glasswareType === 'Crucible' ? -10 : state.glasswareType === 'Desiccator' ? -63 : -90;
    const lidX = canvasRect.left + config.vesselCenterX();
    const lidTop = canvasRect.top + canvas.height / 2 + 50 + state.vesselOffsetY + lidY * scale;
    lidPointerNearby = Math.abs(event.clientX - lidX) < 72 * scale && Math.abs(event.clientY - lidTop) < 35 * scale;
    lidControls.classList.toggle('is-near-lid', lidPointerNearby);
});
config.canvas?.addEventListener('pointerleave', event => {
    if (!lidControls?.contains(event.relatedTarget as Node) && lidMenu?.hidden) {
        lidPointerNearby = false;
        lidControls?.classList.remove('is-near-lid');
    }
});
lidControls?.addEventListener('pointerleave', () => {
    if (lidMenu?.hidden) { lidPointerNearby = false; lidControls.classList.remove('is-near-lid'); }
});
lidTrigger?.addEventListener('click', event => {
    event.stopPropagation();
    if (!lidMenu) return;
    lidMenu.hidden = !lidMenu.hidden;
    lidTrigger.setAttribute('aria-expanded', String(!lidMenu.hidden));
});
lidMenu?.addEventListener('click', event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-lid-action]');
    if (!button) return;
    const type = config.getLabState().glasswareType;
    window.dispatchEvent(new CustomEvent('omnilab:lid-set', {detail: {type, open: button.dataset.lidAction === 'open'}}));
    lidMenu.hidden = true;
    lidTrigger?.setAttribute('aria-expanded', 'false');
    lidTrigger?.focus();
});
document.addEventListener('click', event => {
    if (lidControls && !lidControls.contains(event.target as Node) && lidMenu && lidTrigger) {
        lidMenu.hidden = true;
        lidTrigger.setAttribute('aria-expanded', 'false');
    }
});

window.toggleCustomPopover = ui.toggleCustomPopover;
window.omnilabCondenser = {
    getSupply: () => {
        const state = config.getLabState();
        return {availableG: getCondenserSupply(state), collectedG: state.waterCondensateG};
    },
    collect: (massG: number) => {
        const state = config.getLabState();
        if (!Number.isFinite(massG) || massG <= 0 || massG > getCondenserSupply(state) + 0.000001) return false;
        config.updateLabState({waterCondensateG: state.waterCondensateG + massG});
        return true;
    },
};
window.selectVessel = ui.selectVessel;
window.selectGlassware = (type: string): void => {
    const previousState = config.getLabState();
    const standPatch = standSelectionPatch(previousState, type);
    const selectedChemicals = standPatch.selectedChemicals || previousState.selectedChemicals;
    if (type === 'Volumetric Flask' && selectedChemicals.length) {
        const status = document.getElementById('glassware-status');
        if (status) status.textContent = 'Reset the current chemicals before preparing a measured solution in the flask.';
        return;
    }
    if (!liquidGlassware.has(type) && selectedChemicals.length
        && !(type === 'Condenser' && selectedChemicals.length === 1 && selectedChemicals[0] === 'H2O')) {
        const status = document.getElementById('glassware-status');
        if (status) status.textContent = `Reset the current chemicals before selecting ${type}.`;
        return;
    }
    if (!config.canReceiveInGlassware(type, [], selectedChemicals)) {
        const status = document.getElementById('glassware-status');
        if (status) status.textContent = `${type} cannot hold a reaction pair. Transfer from a source into a reaction vessel.`;
        return;
    }
    removeStorageValue(config.getLabStorageKey('savedPourVolumeMl'));
    const keepAttachments = previousState.apparatusSelected && previousState.glasswareType === type;
    config.updateLabState({ glasswareType: type, apparatusSelected: true, ...standPatch,
        burnerActive: (keepAttachments || previousState.standBaseType === 'Bunsen Burner') && canConnect('heat_zone', type) && previousState.burnerActive,
        burnerAttached: (keepAttachments || previousState.standBaseType === 'Bunsen Burner') && canConnect('heat_zone', type) && previousState.burnerAttached,
        clampActive: keepAttachments && canConnect('clamp_slot', type) && previousState.clampActive,
        watchGlassActive: false, measuredVolumeMl: null });
    const storageKey = config.getLabStorageKey('savedGlasswareType');
    if (config.isSourceGlassware(type)) writeStorageValue(storageKey, type);
    else removeStorageValue(storageKey);
    const mixture = document.getElementById('current-mixture');
    if (mixture && !config.getLabState().selectedChemicals.length) mixture.textContent = `${type} · empty`;
    const status = document.getElementById('glassware-status');
    if (status) status.textContent = type === 'Condenser'
        ? 'Condenser selected. Heat pure water in an open flask or beaker first, then cool its vapor here.'
        : ['Mortar and Pestle', 'Petri Dish', 'Desiccator'].includes(type)
            ? `${type} selected. Use the handling steps in the panel. Chemistry results do not change.`
        : ['Evaporating Dish', 'Crucible', 'Condenser', 'Gas Collection Jar'].includes(type)
            ? `${type} selected. Use its bounded exercise in the panel.`
        : liquidGlassware.has(type)
            ? `${type} selected. Canvas amounts are visual portions; measured exercise values appear in the panel.`
            : `${type} selected. A supported experiment is needed before this tool can process a sample.`;
    window.dispatchEvent(new CustomEvent('omnilab:glassware-selected', { detail: { type } }));
    window.dispatchEvent(new Event('omnilab:apparatus-changed'));
};
window.toggleTheme = ui.toggleTheme;
window.resetLaboratory = interactions.resetLaboratory;
window.fireAIAnalysis = interactions.fireAIAnalysis;
window.allowDrop = interactions.allowDrop;
window.drop = interactions.drop;
