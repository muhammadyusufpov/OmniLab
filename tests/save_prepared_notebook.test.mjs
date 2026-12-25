import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../static/js/saveChemicals.js', import.meta.url), 'utf8');

async function saveSnapshot({ reactionDemo = null, firstExperiment = false, vessel = null, entries }) {
    const handlers = new Map();
    const elements = new Map();
    for (const id of [
        'save-chemicals', 'save-chemicals-status', 'save-experiment-dialog',
        'save-experiment-form', 'save-experiment-name', 'save-experiment-note',
        'save-experiment-error', 'save-experiment-submit'
    ]) {
        elements.set(id, {
            value: '', hidden: false, disabled: false, dataset: { endpoint: '/save/' },
            addEventListener(type, handler) { handlers.set(`${id}:${type}`, handler); },
            removeAttribute() {}, setAttribute() {}, close() {}, focus() {}
        });
    }
    elements.get('save-experiment-name').value = 'Prepared experiment';
    const saved = new Map(Object.entries(entries));
    let request;
    runInNewContext(script, {
        document: { getElementById: id => elements.get(id) ?? null, cookie: 'csrftoken=test' },
        window: {
            reactionDemo, firstExperiment,
            omnilabGetWorkbenchVessel: () => vessel,
            omnilabLabStorage: { getItem: key => saved.get(key) ?? null },
            dispatchEvent() {}, omnilabMarkLabSaved() {}
        },
        Event: class Event {},
        fetch: async (_url, options) => {
            request = JSON.parse(options.body);
            return { ok: true, json: async () => ({ title: 'Prepared experiment' }) };
        }
    });
    await handlers.get('save-experiment-form:submit')({ preventDefault() {} });
    return request.snapshot.storage;
}

test('prepared reaction saves its scoped chemicals under notebook restore keys', async () => {
    const storage = await saveSnapshot({
        reactionDemo: { id: 'sodium-chlorine' },
        vessel: 'beaker',
        entries: {
            savedChemicals: '["H2O"]',
            'reactionDemo:sodium-chlorine:savedChemicals': '["Na","Cl2"]',
            'reactionDemo:sodium-chlorine:savedReaction': '{"equation":"2Na + Cl2"}',
            'measurementInstruments:v1': '{"active":null}'
        }
    });
    assert.equal(storage.savedChemicals, '["Na","Cl2"]');
    assert.equal(storage.savedReaction, '{"equation":"2Na + Cl2"}');
    assert.equal(storage.savedWorkbenchVessel, 'beaker');
    assert.equal(storage['measurementInstruments:v1'], '{"active":null}');
    assert.equal(Object.keys(storage).some(key => key.startsWith('reactionDemo:')), false);
});

test('prepared reaction never saves stale chemicals from an ordinary session', async () => {
    const storage = await saveSnapshot({
        reactionDemo: { id: 'sodium-chlorine' },
        entries: { savedChemicals: '["H2O"]' }
    });
    assert.equal(storage.savedChemicals, undefined);
});

test('first experiment saves its scoped chemicals', async () => {
    const storage = await saveSnapshot({
        firstExperiment: true,
        entries: { 'firstExperiment:v1:savedChemicals': '["Na","Cl2"]' }
    });
    assert.equal(storage.savedChemicals, '["Na","Cl2"]');
});

test('ordinary experiments keep their base storage keys', async () => {
    const storage = await saveSnapshot({ vessel: 'tube', entries: { savedChemicals: '["Na"]' } });
    assert.equal(storage.savedChemicals, '["Na"]');
    assert.equal(storage.savedWorkbenchVessel, 'tube');
});
