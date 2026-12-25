/**
 * Language: resolves, applies and switches the interface language, and
 * keeps the page title and description in step.
 */

import { canonicalUrl } from '../core/addresses.js';
import { state, emit, EVENTS } from '../core/state.js';
import { readStored, writeStored, prefersReducedMotion } from '../core/env.js';
import { TRANSLATIONS, PAGE_META } from './dictionary.js';

const LANGUAGES = ['fr', 'en'];

// Text that lives in attributes (accessible names, image descriptions,
// tooltips) is translated like text content, through a sibling data attribute.
const TRANSLATED_ATTRIBUTES = [
    ['data-i18n-aria', 'aria-label'],
    ['data-i18n-alt', 'alt'],
    ['data-i18n-title', 'title'],
];

/**
 * Looks a key up in the dictionary of the current language.
 * @param {string} key
 * @returns {string|undefined}
 */
export function t(key) {
    return TRANSLATIONS[state.lang][key];
}

/**
 * Priority: the address (a shared link imposes its language), then the
 * visitor's previous choice, then the browser language.
 * @returns {'fr'|'en'}
 */
export function resolveInitialLanguage() {
    const requestedLang = new URLSearchParams(location.search).get('lang');
    if (LANGUAGES.includes(requestedLang)) return requestedLang;
    const storedLang = readStored('lang');
    if (LANGUAGES.includes(storedLang)) return storedLang;
    return (navigator.language || '').startsWith('fr') ? 'fr' : 'en';
}

/**
 * Sets the tab title, the meta description and the canonical address of a page.
 * @param {string} pageId
 */
export function updatePageMeta(pageId) {
    const [title, description] = PAGE_META[state.lang][pageId];
    document.title = title;
    const descriptionTag = document.querySelector('meta[name="description"]');
    if (descriptionTag) descriptionTag.content = description;
    // The address search engines should keep: the page and the language on display.
    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.href = canonicalUrl(pageId, state.lang);
}

// The language lives in the address, which makes a link open in the
// language it was shared in and gives the hreflang tags a meaning. French
// is the bare address. An older entry of the history, reached with Back, is
// put in the language now on display.
function syncLanguageInUrl(lang) {
    const url = new URL(location.href);
    if (lang === 'en') url.searchParams.set('lang', 'en');
    else url.searchParams.delete('lang');
    if (url.href !== location.href) history.replaceState(history.state, '', url.href);
}

// The file is served in French: nothing to change until another language is asked for.
let shownLang = 'fr';

function translateDocument(lang) {
    if (lang === shownLang) return;
    shownLang = lang;
    const dictionary = TRANSLATIONS[lang];

    document.querySelectorAll('[data-i18n]').forEach(element => {
        const text = dictionary[element.getAttribute('data-i18n')];
        if (text !== undefined) element.textContent = text;
    });

    TRANSLATED_ATTRIBUTES.forEach(([source, target]) => {
        document.querySelectorAll(`[${source}]`).forEach(element => {
            const text = dictionary[element.getAttribute(source)];
            if (text !== undefined) element.setAttribute(target, text);
        });
    });
}

/**
 * Switches the whole interface to a language and remembers the choice.
 * @param {'fr'|'en'} lang
 */
export function applyLanguage(lang) {
    state.lang = lang;
    writeStored('lang', lang);
    document.documentElement.setAttribute('lang', lang);
    updatePageMeta(state.page);
    syncLanguageInUrl(lang);
    translateDocument(lang);

    document.querySelectorAll('.lang-btn').forEach(button => {
        const isCurrent = button.dataset.lang === lang;
        button.classList.toggle('is-active', isCurrent);
        button.setAttribute('aria-pressed', String(isCurrent));
    });
    emit(EVENTS.LANGUAGE_CHANGE, { lang });
}

// The texts change inside a view transition: a short, soft cross-fade, only
// the words that change are seen turning into the others (base.css,
// "Language switch"). The class scopes the timing to this switch, so the
// viewer keeps its own transition. Without view transitions, or under
// reduced motion, the texts simply change.
function switchLanguage(lang) {
    if (!document.startViewTransition || prefersReducedMotion()) {
        applyLanguage(lang);
        return;
    }
    const root = document.documentElement;
    root.classList.add('is-switching-language');
    const transition = document.startViewTransition(() => applyLanguage(lang));
    transition.finished.catch(() => {}).finally(() => root.classList.remove('is-switching-language'));
}

/** Wires the language buttons. */
export function initLanguageSwitcher() {
    document.querySelectorAll('.lang-btn').forEach(button => {
        button.addEventListener('click', () => {
            if (button.dataset.lang !== state.lang) switchLanguage(button.dataset.lang);
        });
    });
    window.addEventListener('popstate', () => syncLanguageInUrl(state.lang));
}
