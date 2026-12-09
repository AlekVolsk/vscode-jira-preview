// @ts-check
'use strict';
Object.defineProperty(exports, '__esModule', { value: true });
exports.activate = activate;
exports.deactivate = deactivate;

const vscode = require('vscode');
const path = require('path');
const { randomBytes } = require('node:crypto');
const { PreviewStyles } = require('./preview-styles');
const { parseMarkup } = require('./parser');
const { formatJira, isInsideVerbatim } = require('./formatter');

/**
 * @typedef {import('./formatter').FormatOptions} FormatOptions
 */

/**
 * @param {vscode.TextDocument} document
 * @returns {FormatOptions}
 */
function formatterOptions(document) {
    const config = vscode.workspace.getConfiguration('jiraFormat', document.uri);
    return {
        blankLines: config.get('blankLines'),
        listIndent: config.get('listIndent'),
        cleanupMarkup: config.get('cleanupMarkup'),
        collapseSpaces: config.get('collapseSpaces'),
        eol: document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n',
    };
}

/** @type {vscode.DocumentFormattingEditProvider} */
const formattingProvider = {
    provideDocumentFormattingEdits(document) {
        const source = document.getText();
        const formatted = formatJira(source, formatterOptions(document));
        if (formatted === source) {
            return [];
        }
        const whole = new vscode.Range(document.positionAt(0), document.positionAt(source.length));
        return [vscode.TextEdit.replace(whole, formatted)];
    },
};

/** @type {vscode.DocumentRangeFormattingEditProvider} */
const rangeFormattingProvider = {
    provideDocumentRangeFormattingEdits(document, range) {
        const firstLine = range.start.line;
        const lastLine = range.end.character === 0 && range.end.line > firstLine ? range.end.line - 1 : range.end.line;
        if (isInsideVerbatim(document.getText(), firstLine)) {
            return [];
        }
        const lines = new vscode.Range(firstLine, 0, lastLine, document.lineAt(lastLine).text.length);
        const source = document.getText(lines);
        const formatted = formatJira(source, { ...formatterOptions(document), finalNewline: false });
        if (formatted === source) {
            return [];
        }
        return [vscode.TextEdit.replace(lines, formatted)];
    },
};

/**
 * @param {vscode.ExtensionContext} context
 * @param {vscode.Uri} docUri
 * @returns {vscode.Uri[]}
 */
function resourceRoots(context, docUri) {
    const roots = [vscode.Uri.file(path.dirname(docUri.fsPath)), context.extensionUri];
    const custom = PreviewStyles.customUri(docUri);
    if (custom) { roots.push(vscode.Uri.file(path.dirname(custom.fsPath))); }
    const ws = vscode.workspace.getWorkspaceFolder(docUri);
    if (ws) {
        roots.push(ws.uri);
    }
    return roots;
}

/**
 * @param {vscode.Webview} webview
 * @param {vscode.ExtensionContext} context
 * @param {vscode.TextDocument} document
 * @param {number} [zoom]
 * @returns {string}
 */
function renderHtml(webview, context, document, zoom = 1) {
    const parsed = parseMarkup(document.uri, document.getText(), webview);
    const navigationEnd = parsed.startsWith('<details class="toc"') ? parsed.indexOf('</details>') + 10 : 0;
    const body = parsed.slice(0, navigationEnd)
        + `<main class="jira-document">${parsed.slice(navigationEnd)}</main>`;
    const custom = PreviewStyles.customUri(document.uri);
    const cssUri = webview.asWebviewUri(custom || vscode.Uri.joinPath(context.extensionUri, 'media', 'jira.css'));
    const navigationUri = webview.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, 'media', 'navigation.css'));
    const layoutUri = webview.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, 'media', 'layout.css'));
    const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(context.extensionUri, 'media', 'zoom.js'));
    const nonce = randomBytes(16).toString('hex');
    const csp = [
        `script-src 'nonce-${nonce}'`,
        "default-src 'none'",
        `img-src ${webview.cspSource} https: data:`,
        `style-src ${webview.cspSource} 'unsafe-inline'`,
        `font-src ${webview.cspSource}`,
    ].join('; ');
    const title = 'Preview ' + path.basename(document.uri.fsPath);
    return `<!DOCTYPE html>
<html lang="ru">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="${csp}">
    <link rel="stylesheet" href="${cssUri}">
    <link rel="stylesheet" href="${navigationUri}">
    <link rel="stylesheet" href="${layoutUri}">
    <title>${title}</title>
</head>
<body data-zoom="${zoom}" style="${PreviewStyles.typographyVariables(document.uri)}">
${body}
<script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
}

/**
 * @param {vscode.ExtensionContext} context
 * @returns {void}
 */
function activate(context) {
    /** @type {Map<string, vscode.WebviewPanel>} */
    const panels = new Map();
    /** @type {Map<string, number>} */
    const zooms = new Map();

    /**
     * @param {vscode.ViewColumn} column
     * @returns {void}
     */
    function openPreview(column) {
        const editor = vscode.window.activeTextEditor;
        if (!editor) {
            vscode.window.showErrorMessage('Open .jira file for preview');
            return;
        }
        const document = editor.document;
        const key = document.uri.toString();
        let panel = panels.get(key);
        if (panel) {
            panel.reveal(column);
        } else {
            panel = vscode.window.createWebviewPanel(
                'jiraPreview',
                'Preview ' + path.basename(document.uri.fsPath),
                column,
                {
                    enableCommandUris: true,
                    enableScripts: true,
                    retainContextWhenHidden: true,
                    localResourceRoots: resourceRoots(context, document.uri),
                }
            );
            panels.set(key, panel);
            panel.onDidDispose(() => {
                panels.delete(key);
                zooms.delete(key);
            }, null, context.subscriptions);
            panel.webview.onDidReceiveMessage((message) => {
                if (message?.type !== 'zoom' || typeof message.value !== 'number'
                    || !Number.isFinite(message.value) || message.value < 0.5 || message.value > 3) { return; }
                zooms.set(key, message.value);
            }, null, context.subscriptions);
        }
        panel.webview.html = renderHtml(panel.webview, context, document, zooms.get(key));
    }

    context.subscriptions.push(
        vscode.commands.registerCommand('jiraPreview.showPreview', () => openPreview(vscode.ViewColumn.Active)),
        vscode.commands.registerCommand('jiraPreview.showPreviewToSide', () => openPreview(vscode.ViewColumn.Two)),
        vscode.commands.registerCommand('jiraPreview.openAttachment', (/** @type {string} */ fsPath) => {
            const uri = vscode.Uri.file(fsPath);
            vscode.commands.executeCommand('revealFileInOS', uri);
        })
    );

    context.subscriptions.push(
        vscode.languages.registerDocumentFormattingEditProvider('jira', formattingProvider),
        vscode.languages.registerDocumentRangeFormattingEditProvider('jira', rangeFormattingProvider)
    );

    context.subscriptions.push(vscode.workspace.onDidChangeConfiguration((event) => {
        if (!event.affectsConfiguration('jiraPreview') && !event.affectsConfiguration('markdown.preview')) { return; }
        for (const [key, panel] of panels) {
            const document = vscode.workspace.textDocuments.find((item) => item.uri.toString() === key);
            if (!document) { continue; }
            panel.webview.options = { ...panel.webview.options, localResourceRoots: resourceRoots(context, document.uri) };
            panel.webview.html = renderHtml(panel.webview, context, document, zooms.get(key));
        }
    }));

    context.subscriptions.push(
        vscode.workspace.onDidChangeTextDocument((e) => {
            const panel = panels.get(e.document.uri.toString());
            if (panel) {
                panel.webview.html = renderHtml(panel.webview, context, e.document, zooms.get(e.document.uri.toString()));
            }
        })
    );
}

/**
 * @returns {void}
 */
function deactivate() { }
