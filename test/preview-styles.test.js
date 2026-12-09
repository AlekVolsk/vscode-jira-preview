'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('typography resolves local CSS and inherits Markdown settings', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'jira-styles-'));
    const target = require.resolve('../out/preview-styles');
    const original = Module._load;
    let filename = 'custom.css';
    const config = { fontSize: 14, lineHeight: 1.6, fontFamily: 'Example "Font"' };
    const stub = {
        Uri: { file: (fsPath) => ({ fsPath }) },
        workspace: {
            getWorkspaceFolder: () => ({ uri: { fsPath: directory } }),
            getConfiguration: (section) => ({
                get: (name, fallback) => section === 'jiraPreview' ? filename : config[name] ?? fallback,
            }),
        },
    };
    Module._load = function (name, ...args) {
        return name === 'vscode' ? stub : original.call(this, name, ...args);
    };
    delete require.cache[target];
    try {
        fs.writeFileSync(path.join(directory, 'custom.css'), '.jira-document { color: red; }');
        const { PreviewStyles } = require(target);
        assert.equal(PreviewStyles.customUri({}).fsPath, path.join(directory, 'custom.css'));
        assert.match(PreviewStyles.typographyVariables({}), /--jira-font-size:14px/);
        assert.match(PreviewStyles.typographyVariables({}), /&quot;Font&quot;/);
        filename = 'missing.css';
        assert.equal(PreviewStyles.customUri({}), undefined);
        filename = 'https://example.test/style.css';
        assert.equal(PreviewStyles.customUri({}), undefined);
        filename = '';
        assert.equal(PreviewStyles.customUri({}), undefined);
    } finally {
        Module._load = original;
        delete require.cache[target];
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

test('mandatory image layout and navigation are separate from typography', () => {
    const media = path.join(__dirname, '../media');
    const layout = fs.readFileSync(path.join(media, 'layout.css'), 'utf8');
    assert.match(layout, /display: block !important/);
    assert.match(layout, /max-width: 100% !important/);
    assert.match(layout, /float: none !important/);
    const typography = fs.readFileSync(path.join(media, 'jira.css'), 'utf8');
    assert.ok(!typography.includes('.toc'));
    assert.ok(!typography.includes('--vscode-editor-font-size'));
    assert.match(fs.readFileSync(path.join(media, 'navigation.css'), 'utf8'), /position: sticky/);
});
