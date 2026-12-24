import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.document = { getElementById: () => null };
globalThis.window = { reactionDemo: null, supportedReactionPairs: [] };
const { setupSearchFunction } = await import('../static/js/userInterface/ui.js');

test('chemical search follows replacement and clearing without keyboard events', () => {
    const listeners = new Map();
    const input = {
        value: '',
        addEventListener: (type, handler) => listeners.set(type, handler),
    };
    const cards = [['Zn', 'Zinc'], ['O2', 'Oxygen'], ['Na', 'Sodium']].map(([id, name]) => ({
        dataset: { name: `${id} ${name}` },
        textContent: name,
        hidden: false,
    }));
    const sections = [
        {cards: [cards[0], cards[2]], hidden: false},
        {cards: [cards[1]], hidden: false},
    ].map(section => ({
        ...section,
        querySelector: () => section.cards.find(card => !card.hidden) || null,
    }));
    const previousDocument = globalThis.document;
    globalThis.document = {
        getElementById: () => input,
        querySelectorAll: selector => selector.includes('chemical-card-item') ? cards : sections,
    };
    try {
        setupSearchFunction();
        const edit = value => {
            input.value = value;
            listeners.get('input')?.call(input, { type: 'input' });
            return cards.filter(card => !card.hidden).map(card => card.textContent);
        };
        assert.deepEqual(edit('zinc'), ['Zinc']);
        assert.equal(sections[1].hidden, true);
        assert.deepEqual(edit(' oxygen '), ['Oxygen']);
        assert.equal(sections[0].hidden, true);
        assert.deepEqual(edit('O2'), ['Oxygen']);
        assert.deepEqual(edit('no match'), []);
        assert.deepEqual(edit(''), ['Zinc', 'Oxygen', 'Sodium']);
        assert.ok(sections.every(section => !section.hidden));
    } finally {
        globalThis.document = previousDocument;
    }
});
