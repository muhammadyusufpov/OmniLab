const button = document.getElementById('save-chemicals');
const status = document.getElementById('save-chemicals-status');
const dialog = document.getElementById('save-experiment-dialog');
const form = document.getElementById('save-experiment-form');
const nameInput = document.getElementById('save-experiment-name');
const noteInput = document.getElementById('save-experiment-note');
const error = document.getElementById('save-experiment-error');
const submit = document.getElementById('save-experiment-submit');
const keys = ['savedChemicals', 'savedLiquidColor', 'savedPourVolumeMl', 'savedReaction', 'savedGlasswareType', 'twoVessels', 'measuredGlassware:v1', 'manualGlassware:v1', 'physicalTools:v1', 'experimentalApparatus:v1', 'measurementInstruments:v1'];
const scopedKeys = new Set(['savedChemicals', 'savedLiquidColor', 'savedPourVolumeMl', 'savedReaction', 'savedGlasswareType', 'twoVessels']);

button?.addEventListener('click', () => {
    status.textContent = '';
    error.hidden = true;
    noteInput.removeAttribute('aria-invalid');
    dialog.showModal();
    nameInput.focus();
});
document.getElementById('save-experiment-close')?.addEventListener('click', () => dialog.close());
document.getElementById('save-experiment-cancel')?.addEventListener('click', () => dialog.close());
noteInput?.addEventListener('input', () => {
    if (noteInput.value.length <= 280) {
        error.hidden = true;
        noteInput.removeAttribute('aria-invalid');
    }
});
form?.addEventListener('submit', async event => {
    event.preventDefault();
    if (noteInput.value.length > 280) {
        error.textContent = 'Keep your note to 280 characters or fewer.';
        error.hidden = false;
        noteInput.setAttribute('aria-invalid', 'true');
        noteInput.focus();
        return;
    }
    window.dispatchEvent(new Event('omnilab:before-save'));
    const storage = {};
    const scopedPrefix = window.reactionDemo?.id
        ? `reactionDemo:${window.reactionDemo.id}:`
        : window.firstExperiment ? 'firstExperiment:v1:' : '';
    for (const key of keys) {
        const storageKey = scopedPrefix && scopedKeys.has(key) ? `${scopedPrefix}${key}` : key;
        const value = window.omnilabLabStorage.getItem(storageKey);
        if (value !== null) storage[key] = value;
    }
    const vessel = window.omnilabGetWorkbenchVessel?.();
    if (vessel) storage.savedWorkbenchVessel = vessel;
    const csrf = document.cookie.split('; ').find(part => part.startsWith('csrftoken='))?.slice(10) || '';
    submit.disabled = true;
    error.hidden = true;
    try {
        const response = await fetch(button.dataset.endpoint, {
            method: 'POST', credentials: 'same-origin',
            headers: {'Content-Type': 'application/json', 'X-CSRFToken': decodeURIComponent(csrf)},
            body: JSON.stringify({title: nameInput.value.trim(), note: noteInput.value, snapshot: {version: 1, storage}})
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not save your experiment.');
        dialog.close();
        status.textContent = result.title + ' saved.';
        window.omnilabMarkLabSaved();
        nameInput.value = '';
        noteInput.value = '';
    } catch (exc) {
        error.textContent = exc.message || 'Could not save. Try again.';
        error.hidden = false;
    } finally {
        submit.disabled = false;
    }
});
