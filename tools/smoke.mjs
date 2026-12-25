/**
 * Smoke test: opens every page of the site in Chrome, on a computer screen and
 * on a phone, and fails on the first sign of trouble: a script error, a
 * missing file, a page that stays hidden or wider than the screen, or a menu
 * that does not lead anywhere. Requests to other sites are blocked.
 *
 *   npm run smoke          with the Chrome installed on the machine
 *   CHROME=/path npm run smoke
 */

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = new URL('../', import.meta.url);
const TYPES = {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
    '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.ico': 'image/x-icon',
    '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.bin': 'application/octet-stream',
};
const SCREENS = {
    computer: { viewport: { width: 1366, height: 768 } },
    phone: { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};
const SETTLE_MS = 600;

// Same addresses as GitHub Pages: /dessins is served by dessins.html.
async function answer(request, response) {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const names = path.endsWith('/') ? [`${path}index.html`] : [path, `${path}.html`];
    for (const name of names) {
        try {
            const body = await readFile(fileURLToPath(new URL(`.${name}`, ROOT)));
            response.writeHead(200, { 'Content-Type': TYPES[extname(name)] || 'application/octet-stream' });
            response.end(body);
            return;
        } catch {
            // Next name.
        }
    }
    response.writeHead(404);
    response.end();
}

async function addresses() {
    const sitemap = await readFile(new URL('sitemap.xml', ROOT), 'utf8');
    const listed = [...sitemap.matchAll(/<loc>https:\/\/[^/]+(\/[^<]*)<\/loc>/g)].map(match => match[1].replace('&amp;', '&'));
    return [...new Set([...listed, '/?lang=en', '/projet-a-suivre', '/mentions-legales.html', '/404.html'])];
}

async function openPage(context, base, address) {
    const problems = [];
    const page = await context.newPage();
    page.on('pageerror', error => problems.push(`script error: ${error.message}`));
    page.on('response', response => {
        if (response.status() >= 400) problems.push(`${response.status()} on ${response.url().replace(base, '')}`);
    });
    await page.goto(base + address);
    await page.waitForTimeout(SETTLE_MS);
    const found = await page.evaluate(() => {
        const shown = document.querySelector('.page.is-active') || document.body;
        return {
            isVisible: getComputedStyle(shown).opacity === '1' && shown.innerText.trim().length > 0,
            overflow: document.documentElement.scrollWidth - window.innerWidth,
            hasMenu: Boolean(document.getElementById('burger-btn')),
        };
    });
    if (!found.isVisible) problems.push('nothing on display');
    if (found.overflow > 0) problems.push(`${found.overflow}px wider than the screen`);
    if (found.hasMenu) {
        await page.click('#burger-btn');
        await page.click('.menu-nav-item[data-target="hobbies"]');
        await page.waitForTimeout(SETTLE_MS);
        if (!await page.evaluate(() => document.getElementById('page-hobbies').classList.contains('is-active'))) problems.push('the menu leads nowhere');
    }
    await page.close();
    return problems;
}

const server = createServer(answer);
await new Promise(resolve => {
    server.listen(0, '127.0.0.1', resolve);
});
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
let failures = 0;
let opened = 0;
for (const [screen, options] of Object.entries(SCREENS)) {
    const context = await browser.newContext({ ...options, serviceWorkers: 'block' });
    await context.route(url => !url.href.startsWith(base) && url.protocol.startsWith('http'), route => route.abort());
    for (const address of await addresses()) {
        const problems = await openPage(context, base, address);
        opened += 1;
        failures += problems.length;
        problems.forEach(problem => console.error(`${screen} ${address}: ${problem}`));
    }
    await context.close();
}
await browser.close();
server.close();
console.log(`${opened} openings, ${failures} problem(s).`);
process.exitCode = failures ? 1 : 0;
