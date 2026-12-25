/**
 * Writes one HTML file per page of the site, from index.html, so that each
 * project has its own address, title, description and text for search engines
 * and for the assistants that do not run scripts. Also writes sitemap.xml.
 *
 * Run by build.mjs ("npm run build", "npm run build:check").
 */

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { PAGE_META } from '../js/i18n/dictionary.js';
import { PAGE_SLUGS, SITE_URL, canonicalUrl } from '../js/core/addresses.js';

// Nothing to read there yet: they open, but search engines are asked to skip them.
const EMPTY_PAGES = ['project-4', 'hobbies'];
// Pages with a picture on the first screen.
const OPENS_ON_A_PICTURE = ['projects', 'project-2', 'project-diploma', 'drawings', 'diploma'];
const PAGE_BLOCK = /^ {8}<section class="page[ "][^\n]*id="page-([a-z0-9-]+)">\n[\s\S]*?^ {8}<\/section>$/gm;

const isCheck = process.argv.includes('--check');
const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const escapeHtml = text => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

function replaceOnce(html, pattern, replacement) {
    if (html.split(pattern).length !== 2) throw new Error(`Expected exactly once in index.html: ${pattern}`);
    return html.replace(pattern, () => replacement);
}

function structuredData(pageId, title, description) {
    const url = canonicalUrl(pageId, 'fr');
    const crumbs = [['Even ANICET', SITE_URL]];
    if (pageId.startsWith('project-')) crumbs.push([PAGE_META.fr.projects[0].split(' | ')[0], canonicalUrl('projects', 'fr')]);
    crumbs.push([title.split(' | ')[0], url]);
    return JSON.stringify({
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'WebPage',
                '@id': url,
                url,
                'name': title,
                description,
                'inLanguage': 'fr',
                'isPartOf': { '@type': 'WebSite', 'name': 'Even ANICET', 'url': SITE_URL },
                'author': { '@type': 'Person', 'name': 'Even ANICET', 'jobTitle': "Architecte d'intérieur", 'url': SITE_URL },
            },
            {
                '@type': 'BreadcrumbList',
                'itemListElement': crumbs.map(([name, item], index) => ({ '@type': 'ListItem', 'position': index + 1, name, item })),
            },
        ],
    }, null, 2).replace(/^/gm, '    ');
}

// Asked for with the page, without waiting for the styles: it shows sooner.
function firstPicturePreload(source, pageId) {
    if (!OPENS_ON_A_PICTURE.includes(pageId)) return '';
    const page = source.slice(source.indexOf(`id="page-${pageId}"`));
    const [, src, srcset, sizes] = page.match(/<img [^>]*?src="([^"]+)" srcset="([^"]+)" sizes="([^"]+)"/);
    return `    <link rel="preload" href="${src}" as="image" imagesrcset="${srcset}" imagesizes="${sizes}" fetchpriority="high">\n`;
}

function buildHead(source, pageId) {
    const [title, description] = PAGE_META.fr[pageId];
    const french = canonicalUrl(pageId, 'fr');
    const text = escapeHtml(description);
    let html = source;
    const swap = (pattern, replacement) => { html = replaceOnce(html, pattern, replacement); };

    swap(/<!DOCTYPE html>\n/, '<!DOCTYPE html>\n<!-- Written by tools/build-pages.mjs from index.html: do not edit, run "npm run build". -->\n');
    swap(/<title>[^<]*<\/title>/, `<title>${escapeHtml(title)}</title>`);
    swap(/<meta name="description"[^>]*>/, `<meta name="description" content="${text}">${EMPTY_PAGES.includes(pageId) ? '\n    <meta name="robots" content="noindex, follow">' : ''}`);
    swap(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${escapeHtml(title)}">`);
    swap(/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${text}">`);
    swap(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${french}">`);
    swap(/<meta name="twitter:title"[^>]*>/, `<meta name="twitter:title" content="${escapeHtml(title)}">`);
    swap(/<meta name="twitter:description"[^>]*>/, `<meta name="twitter:description" content="${text}">`);
    swap(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${french}">`);
    swap(/<link rel="alternate" hreflang="fr"[^>]*>/, `<link rel="alternate" hreflang="fr" href="${french}">`);
    swap(/<link rel="alternate" hreflang="en"[^>]*>/, `<link rel="alternate" hreflang="en" href="${canonicalUrl(pageId, 'en')}">`);
    swap(/<link rel="alternate" hreflang="x-default"[^>]*>/, `<link rel="alternate" hreflang="x-default" href="${french}">`);
    swap(/(?<=<script type="application\/ld\+json">\n)[\s\S]*?(?=\n {4}<\/script>)/, structuredData(pageId, title, description));
    // Its own first picture instead of the poster of the home film.
    swap(/ {4}<link rel="preload" href="assets\/video\/film-poster\.webp"[^\n]*\n/, firstPicturePreload(source, pageId));
    return html;
}

function buildPage(source, pageId) {
    const seen = [];
    const html = buildHead(source, pageId).replace(PAGE_BLOCK, (block, id) => {
        seen.push(id);
        const resting = block.replace('<section class="page is-active"', '<section class="page"');
        // The pictures of the other pages wait until they are wanted.
        if (id !== pageId) return `        <template data-page>\n${resting.replace(/<img (?![^>]* loading=)/g, '<img loading="lazy" ')}\n        </template>`;
        const opening = OPENS_ON_A_PICTURE.includes(id) ? resting.replace(/<img [^>]*>/, tag => tag.replace(' loading="lazy"', '')) : resting;
        // On display from the start, before any script; alone in its file, it takes the main heading.
        return opening.replace('<section class="page', '<section class="page is-active').replace(/<h2([^>]*)>([\s\S]*?)<\/h2>/, '<h1$1>$2</h1>');
    });
    const missing = Object.keys(PAGE_SLUGS).filter(id => !seen.includes(id));
    if (missing.length || seen.length !== Object.keys(PAGE_SLUGS).length) throw new Error(`Pages not found in index.html: ${missing}`);
    return html;
}

function buildSitemap(previous, changed) {
    const today = new Date().toISOString().slice(0, 10);
    const urls = Object.keys(PAGE_SLUGS).filter(id => !EMPTY_PAGES.includes(id)).map(id => {
        const french = canonicalUrl(id, 'fr');
        const known = previous.split('<url>').find(entry => entry.includes(`<loc>${french}</loc>`))?.match(/<lastmod>([^<]+)/)?.[1];
        const date = known && !changed ? known : today;
        const link = (lang, href) => `    <xhtml:link rel="alternate" hreflang="${lang}" href="${href}"/>`;
        return ['  <url>', `    <loc>${french}</loc>`, `    <lastmod>${date}</lastmod>`, link('fr', french), link('en', canonicalUrl(id, 'en')), '  </url>'].join('\n');
    });
    return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">', ...urls, '</urlset>', ''].join('\n');
}

const source = read('index.html');
const outdated = [];

function put(file, content) {
    if (existsSync(new URL(`../${file}`, import.meta.url)) && read(file) === content) return;
    outdated.push(file);
    if (!isCheck) writeFileSync(new URL(`../${file}`, import.meta.url), content);
}

Object.entries(PAGE_SLUGS).filter(([, slug]) => slug).forEach(([id, slug]) => put(`${slug}.html`, buildPage(source, id)));
put('sitemap.xml', buildSitemap(read('sitemap.xml'), !isCheck && outdated.length > 0));

if (isCheck && outdated.length) {
    console.error(`Out of date, run "npm run build": ${outdated.join(', ')}`);
    process.exit(1);
}
console.warn(outdated.length ? `Written: ${outdated.join(', ')}` : 'Pages up to date.');
