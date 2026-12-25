/**
 * Public addresses of the pages. Shared by the router, by the page title and
 * by tools/build-pages.mjs, which writes one HTML file per address.
 */

export const SITE_URL = 'https://even-anc.com/';

// Page id -> address, next to the home page: even-anc.com/dessins.
export const PAGE_SLUGS = {
    'home': '',
    'projects': 'projets',
    'project-diploma': 'projet-diplome',
    'project-2': 'projet-paterr-suisse',
    'project-3': 'synthese-etudes',
    'project-4': 'projet-a-suivre',
    'drawings': 'dessins',
    'diploma': 'diplome',
    'hobbies': 'hobbies',
};

// Former addresses that may still be shared: they open their page, and the
// address bar then shows the current one.
const LEGACY_SLUGS = {
    'projet-03': 'project-3',
};

// A Map, not a plain object: an address such as "constructor" would otherwise
// resolve to a member inherited from Object.prototype.
const SLUG_TO_PAGE = new Map([
    ...Object.entries(LEGACY_SLUGS),
    ...Object.entries(PAGE_SLUGS).filter(([, slug]) => slug).map(([id, slug]) => [slug, id]),
]);

/**
 * @param {string} slug
 * @returns {string|null} a page id, or null for an unknown address
 */
export function pageOfSlug(slug) {
    return SLUG_TO_PAGE.get(slug) || null;
}

/**
 * The one address search engines should keep for a page.
 * @param {string} pageId
 * @param {'fr'|'en'} lang
 * @returns {string}
 */
export function canonicalUrl(pageId, lang) {
    return `${SITE_URL}${PAGE_SLUGS[pageId]}${lang === 'en' ? '?lang=en' : ''}`;
}

/**
 * @param {MouseEvent} event
 * @returns {boolean} true when the visitor asks for a new tab or window: the browser follows the link itself
 */
export function opensElsewhere(event) {
    return event.ctrlKey || event.metaKey || event.shiftKey;
}
