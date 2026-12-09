'use strict';
const vscode = acquireVsCodeApi();
const documentContent = document.querySelector('.jira-document');
let zoom = Number(document.body.dataset.zoom) || 1;

function applyZoom(value, notify = true) {
    zoom = Math.min(3, Math.max(0.5, Math.round(value * 100) / 100));
    documentContent.style.zoom = String(zoom);
    if (notify) vscode.postMessage({ type: 'zoom', value: zoom });
}

applyZoom(zoom, false);
documentContent.addEventListener('wheel', (event) => {
    if (!event.ctrlKey || event.deltaY === 0) return;
    event.preventDefault();
    applyZoom(zoom + (event.deltaY < 0 ? 0.1 : -0.1));
}, { passive: false });
document.addEventListener('keydown', (event) => {
    if (event.ctrlKey && event.key === '0') {
        event.preventDefault();
        applyZoom(1);
    }
});
