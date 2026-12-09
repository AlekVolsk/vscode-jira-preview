'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

test('zoom handles Ctrl+wheel, limits and reset without persisting webview state', () => {
    const listeners = {};
    const messages = [];
    const content = { style: {}, addEventListener: (name, fn) => { listeners[name] = fn; } };
    const context = {
        acquireVsCodeApi: () => ({ postMessage: (message) => messages.push(message) }),
        document: {
            body: { dataset: { zoom: '1.4' } },
            querySelector: () => content,
            addEventListener: (name, fn) => { listeners[name] = fn; },
        },
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../media/zoom.js'), 'utf8'), context);
    assert.equal(content.style.zoom, '1.4');
    assert.equal(messages.length, 0);
    let prevented = 0;
    const wheel = (ctrlKey, deltaY) => listeners.wheel({ ctrlKey, deltaY,
        preventDefault: () => { prevented++; } });
    wheel(false, -1);
    assert.equal(content.style.zoom, '1.4');
    assert.equal(prevented, 0);
    wheel(true, -1);
    assert.equal(content.style.zoom, '1.5');
    for (let i = 0; i < 50; i++) wheel(true, -1);
    assert.equal(content.style.zoom, '3');
    for (let i = 0; i < 50; i++) wheel(true, 1);
    assert.equal(content.style.zoom, '0.5');
    listeners.keydown({ ctrlKey: true, key: '0', preventDefault: () => {} });
    assert.equal(content.style.zoom, '1');
    assert.equal(messages.at(-1).value, 1);
});
