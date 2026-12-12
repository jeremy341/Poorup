// Generated from client-ts/design-v2/preview-loader.ts. Do not edit directly.
import { installParlorBoardArt } from './parlor-board-art.js';
import { installParlorPlayerPieces } from './parlor-player-pieces.js';
let activation;
// The main entry only imports this module for the local React preview.
export function activateLocalParlorPreview() {
    activation ??= new Promise((resolve, reject) => {
        const sheet = document.createElement('link');
        sheet.rel = 'stylesheet';
        sheet.href = new URL('./parlor-desktop.css', import.meta.url).href;
        sheet.addEventListener('load', resolve, { once: true });
        sheet.addEventListener('error', () => {
            sheet.remove();
            reject(new Error('Could not load the optional desktop preview styles'));
        }, { once: true });
        document.head.append(sheet);
    }).then(() => {
        document.documentElement.dataset.poorupPreview = 'parlor';
        installParlorPlayerPieces();
        installParlorBoardArt(document.querySelector('#board-grid'));
        return true;
    });
    return activation;
}
