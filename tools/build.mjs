/**
 * Bundles what the browser downloads: one stylesheet and one script instead of
 * a hundred files, and a light preview of every picture. Then points
 * index.html at them and writes the pages (build-pages.mjs).
 *
 *   npm run build          after any change of css/, js/, index.html or of a picture
 *   npm run build:check    fails when a file is out of date (run by the lint)
 */

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

// Safari 15 is the oldest browser the site supports.
const TARGET = ['safari15', 'chrome100', 'firefox100'];
const PREVIEW_WIDTH_PX = 14;

const root = new URL('../', import.meta.url);
const isCheck = process.argv.includes('--check');
const read = file => readFileSync(new URL(file, root), 'utf8');
const outdated = [];

function put(file, content) {
    const target = new URL(file, root);
    if (existsSync(target) && read(file).replace(/\r\n/g, '\n') === content.replace(/\r\n/g, '\n')) return;
    outdated.push(file);
    if (!isCheck) writeFileSync(target, content);
}

async function bundle(entry, options) {
    const result = await esbuild.build({
        entryPoints: [fileURLToPath(new URL(entry, root))],
        bundle: true,
        minify: true,
        write: false,
        target: TARGET,
        charset: 'utf8',
        legalComments: 'none',
        logLevel: 'warning',
        ...options,
    });
    return result.outputFiles[0].text;
}

// The home page shows the top of the projects page: same cards, written here so that there is one
// source to maintain and nothing to add once the page is on screen. The whole preview is a single
// link, which cannot hold links nor a second set of names: plain boxes, without alternative texts.
function copyCards(html) {
    const cards = html.match(/<div class="projects-patchwork">\r?\n([\s\S]*?)\n {16}<\/div>/)[1]
        .replace(/<!--[\s\S]*?-->\s*/g, '')
        .replace(/\s*<svg class="sketch-rect-svg"[\s\S]*?<\/svg>/g, '')
        .replace(/<a href="[^"]*" class="([^"]*)"[^>]*>/g, '<div class="$1">')
        .replace(/<\/a>/g, '</div>')
        .replace(/ alt="[^"]*"( data-i18n-alt="[^"]*")?/g, ' alt="" draggable="false" loading="lazy"');
    // The last card, to come, lies below the window.
    const shown = cards.slice(0, cards.search(/<div class="patchwork-item patchwork-item--small/)).trim();
    const copy = `<div class="projects-patchwork projects-patchwork--preview">\n                    ${shown}\n                </div>`;
    return html.replace(/(<!-- copy of the cards -->)[\s\S]*?(<!-- end of the copy -->)/, (_, start, end) => start + copy + end);
}

function picturesOf(html) {
    return [...new Set([...html.matchAll(/<img\b[^>]*?\ssrc="([^"]+\.webp)"/g)].map(match => match[1]))].sort();
}

// A few colours of the picture, blurred by the browser as it stretches them. A picture with a
// transparent background has none: the preview would stay visible behind it.
async function previewRule(sharp, src) {
    const picture = sharp(fileURLToPath(new URL(src, root)));
    if (!(await picture.stats()).isOpaque) return `/* transparent: ${src} */`;
    const data = await picture.resize({ width: PREVIEW_WIDTH_PX }).webp({ quality: 40, effort: 6 }).toBuffer();
    return `img[src="${src}"]{background-image:url(data:image/webp;base64,${data.toString('base64')})}`;
}

// The previews are only drawn again when a picture appears, disappears or changes: another
// machine would not write exactly the same bytes, so the check compares the list and the sources.
async function buildPreviews(html) {
    const pictures = picturesOf(html);
    const stamp = createHash('sha256');
    pictures.forEach(src => stamp.update(src).update(readFileSync(new URL(src, root))));
    const header = `/* Written by tools/build.mjs: do not edit. ${stamp.digest('hex').slice(0, 16)} */`;
    const file = 'build/previews.css';
    if (existsSync(new URL(file, root)) && read(file).startsWith(header)) return read(file).replace(/\r\n/g, '\n');
    if (isCheck) {
        outdated.push(file);
        return '';
    }
    const { default: sharp } = await import('sharp');
    const rules = await Promise.all(pictures.map(src => previewRule(sharp, src)));
    const css = `${[header, ...rules].join('\n')}\n`;
    put(file, css);
    return css;
}

// The address changes with the content: a browser keeps each version for good (sw.js).
function pointTo(html, file, content) {
    const version = createHash('sha256').update(content).digest('hex').slice(0, 10);
    const pattern = new RegExp(`${file.replace('.', '\\.')}(\\?v=\\w+)?"`, 'g');
    if ((html.match(pattern) || []).length !== 1) throw new Error(`Expected exactly once in index.html: ${file}`);
    return html.replace(pattern, `${file}?v=${version}"`);
}

// The only inline script of the page is allowed by its hash.
function allowInlineScript(html) {
    const code = html.match(/<script>([\s\S]*?)<\/script>/)[1].replace(/\r\n/g, '\n');
    const hash = createHash('sha256').update(code).digest('base64');
    return html.replace(/script-src 'self'( 'sha256-[^']+')?/, `script-src 'self' 'sha256-${hash}'`);
}

mkdirSync(new URL('build', root), { recursive: true });
const source = read('index.html');
const files = {
    'build/site.css': await bundle('css/main.css', { external: ['*.woff2', '*.woff', '*.webp', '*.png', '*.svg'] }),
    'build/site.js': await bundle('js/main.js', { format: 'iife' }),
};
Object.entries(files).forEach(([file, content]) => put(file, content));
files['build/previews.css'] = await buildPreviews(source);

let page = allowInlineScript(copyCards(source));
Object.entries(files).forEach(([file, content]) => { page = pointTo(page, file, content); });
put('index.html', page);

if (isCheck && outdated.length) {
    console.error(`Out of date, run "npm run build": ${outdated.join(', ')}`);
    process.exit(1);
}
console.warn(outdated.length ? `Written: ${outdated.join(', ')}` : 'Bundles up to date.');
await import('./build-pages.mjs');
