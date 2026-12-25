import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const script = readFileSync(new URL('../static/js/labSession.js', import.meta.url), 'utf8');

function lab() {
  const windowEvents = new Map();
  const documentEvents = new Map();
  let activeExperiment = false;
  const window = {
    location: {href: 'https://omnilab.ink/lab/', origin: 'https://omnilab.ink'},
    addEventListener(name, callback) { windowEvents.set(name, callback); },
    omnilabHasActiveExperiment() { return activeExperiment; },
  };
  const document = {
    getElementById() { return null; },
    addEventListener(name, callback) { documentEvents.set(name, callback); },
  };
  vm.runInNewContext(script, {window, document, URL, setTimeout});
  windowEvents.get('load')();
  return {
    window,
    setActive(value) { activeExperiment = value; },
    click(link) {
      documentEvents.get('click')({
        button: 0,
        target: {closest: () => link},
      });
    },
    warns() {
      const event = {prevented: false, preventDefault() { this.prevented = true; }};
      windowEvents.get('beforeunload')(event);
      return event.prevented;
    },
  };
}

test('empty lab and menu clicks do not warn', () => {
  const page = lab();
  page.click(null);
  assert.equal(page.warns(), false);
  page.window.omnilabMarkLabDirty();
  assert.equal(page.warns(), false);
});

test('unsaved experiment warns on refresh and tab close, then reset clears it', () => {
  const page = lab();
  page.setActive(true);
  page.window.omnilabLabStorage.setItem('savedChemicals', '["H2O"]');
  assert.equal(page.warns(), true);
  assert.equal(page.warns(), true);
  page.window.omnilabMarkLabSaved();
  page.setActive(false);
  assert.equal(page.warns(), false);
});

test('internal OmniLab links do not warn, while external navigation does', () => {
  const page = lab();
  page.setActive(true);
  page.window.omnilabMarkLabDirty();
  page.click({href: 'https://omnilab.ink/guides/', target: '', hasAttribute: () => false});
  assert.equal(page.warns(), false);
  const other = lab();
  other.setActive(true);
  other.window.omnilabMarkLabDirty();
  other.click({href: 'https://example.org/', target: '', hasAttribute: () => false});
  assert.equal(other.warns(), true);
});
