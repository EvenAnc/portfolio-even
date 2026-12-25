/**
 * Runs first on the pages written by tools/build-pages.mjs. Each of those files
 * shows search engines one page only and keeps the others in <template>
 * elements; this puts them back in place, and the site is whole again.
 */
document.querySelectorAll('template[data-page]').forEach(template => template.replaceWith(template.content));
