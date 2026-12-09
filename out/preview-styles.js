// @ts-check
'use strict';
const vscode = require('vscode');
const path = require('node:path');
const fs = require('node:fs');

/** Resolve local typography and Markdown preview settings. */
class PreviewStyles {
    /** @param {vscode.Uri} documentUri @returns {vscode.Uri | undefined} */
    static customUri(documentUri) {
        const value = vscode.workspace.getConfiguration('jiraPreview', documentUri).get('typographyStylesheet', '');
        if (!value.trim()) { return undefined; }
        const folder = vscode.workspace.getWorkspaceFolder(documentUri);
        const base = folder?.uri.fsPath || path.dirname(documentUri.fsPath);
        const filename = path.resolve(base, value);
        try {
            if (path.extname(filename).toLowerCase() === '.css' && fs.statSync(filename).isFile()) {
                return vscode.Uri.file(filename);
            }
        } catch { return undefined; }
        return undefined;
    }

    /** @param {string} value */
    static escape(value) {
        return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
            .replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    /** @param {vscode.Uri} documentUri */
    static typographyVariables(documentUri) {
        const config = vscode.workspace.getConfiguration('markdown.preview', documentUri);
        const size = config.get('fontSize', 14);
        const height = config.get('lineHeight', 1.6);
        const font = config.get('fontFamily', '');
        const fontSize = Number.isFinite(size) && size > 0 ? size : 14;
        const lineHeight = Number.isFinite(height) && height > 0 ? height : 1.6;
        return PreviewStyles.escape(`--jira-font-size:${fontSize}px;--jira-line-height:${lineHeight};`
            + (font ? `--jira-font-family:${font};` : ''));
    }
}

module.exports.PreviewStyles = PreviewStyles;
