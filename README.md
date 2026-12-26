# Even Anicet, portfolio

Source of the portfolio of Even Anicet, interior architect: https://even-anc.com

The site is bilingual (French and English) and shows projects, drawings, a diploma page and a contact form. It is plain static files.

## Stack

- Vanilla HTML, CSS and JavaScript, no framework. `npm run build` bundles `css/` and `js/` into one stylesheet and one script (esbuild), and writes one page per address (`dessins.html`, `projets.html`...) from `index.html`. Its output is committed: what is in the repository is what is served.
- PDF.js (3.11.174) and three.js (0.186.1), vendored in `vendor/` with their licences and loaded only when needed: PDF.js, with its integrity hash, at the first plan opened, three.js when the 3D site model comes near the screen. Scrolling and movement are native: no library.
- A service worker (`sw.js`) for long-lived caching.

## Project structure

```
index.html            the source: every section lives in this file
dessins.html, ...     one file per address, written from index.html, never edited by hand
build/                site.css, site.js and previews.css (a tiny blurred image behind each picture), written from css/, js/ and the pictures
tools/build.mjs       npm run build: writes build/ and the pages
tools/build-pages.mjs writes the pages and sitemap.xml
tools/smoke.mjs       npm run smoke: opens every page and looks for trouble
404.html              error page
mentions-legales.html legal notice
sw.js                 service worker
css/                  one stylesheet per component, bundled in the order of main.css
  main.css            the list
  fonts-google.css    Google fonts served by the site itself
  base.css            tokens, font, reset, utilities, focus ring
  layout.css          header, page containers, footer, next-page link
  menu.css            full-screen navigation
  frame.css           shared media primitives: torn frame, red rectangle, sheet
  home.css            hero, showcase, projects shortcut, notebook
  contact.css         contact form and contact details
  projects-hub.css    patchwork of polaroid cards
  project-detail.css  project page: board, panels, section stack
  carousel.css        sheet carousel and its comic heading
  drawings.css        drawings gallery and sketches grid
  quote-band.css      closing quote pinned at the centre of the screen, next arrow rising under it
  diploma.css         diploma page
  site-model.css      3D site model of the diploma project
  studies.css         study overview: one compact panel per school project
  lightbox.css        viewer for drawings and plans
  film.css            silent film preview and film player
  floor-descent.css   PATERR: the building level by level
  before-after.css    PATERR: photo and render under a sliding line
  paterr.css          PATERR page: map, zoning, models and layout
  motion.css          page change, entrance, play and pause icons
  reduced-motion.css  prefers-reduced-motion overrides, last
js/
  main.js             entry point, starts every feature in a fixed order
  router.js           page display and history, one address per page
  page-images.js      pictures fetched and decoded ahead, on this page and on the next one
  page-scroll.js      scroll to a point of a page, scrollbar width
  unwrap-pages.js     puts the pages that are not on display back in the document, first of all
  i18n/               language resolution (i18n.js) and texts (dictionary.js)
  lightbox/           viewer, gestures, PDF rendering, and triggers.js, which reads each gallery from the page
  site-model/         3D site model: loading, scene, drawing loop, motion, sun, compass, polaroid
  core/               shared state and helpers: environment and device checks, loading on sight, focus of the modal windows, swipes, animations (motion.js), start in slices (tasks.js), long runs of images (image-sequence.js, image-decoder.js, level-path.js)
  header.js, menu.js, hero.js, carousel.js, contact.js, notebook.js,
  favicon.js, touch-reveal.js, keyboard-activation.js, visite.js
  film-preview.js, film-player.js            silent preview, then the whole film over the page
  floor-descent.js, before-after.js,
  decode-worker.js    decodes the images of the building away from the page; loaded on its own, not part of the bundle
  paterr-map.js, paterr-zoning.js, paterr-models.js    the blocks of the PATERR page
  sketch-idle.js      clock of the boiling lines, rest of the endless animations off screen
  sketch-frames.js    five takes of the red sketch frame, dealt out across the site (sketch-noise.js, and sketch-frames-takes.js, precomputed)
  sketchbook.js       follows the pointer over the sketches and picks the one that grows
vendor/               PDF.js, three.js, with their licences
PDF/                  plan and section PDFs; opt/ holds their WebP previews
dessin/opt/           optimised drawings (WebP, 1x and 2x); croquis-XX are the sketches, each number bound to one drawing
photo/opt/            optimised photograph
assets/               images and illustrations; opt/etudes/ holds the study overview views (WebP, 1x and 2x) and videos (H.264 MP4, no sound, with a WebP poster)
fonts/                the display font (woff, woff2)
defaultsite/          stale-redirect catch-up page (noindex), kept for visitors who cached an old 301
.well-known/          security.txt
CNAME, .nojekyll      GitHub Pages configuration
robots.txt, sitemap.xml, og-card-v3.gif, apple-touch-icon.png, favicon_1.svg
package.json, package-lock.json            the build tools and the linters, with pinned versions
eslint.config.js, .stylelintrc.json, .htmlvalidate.json, .editorconfig
.github/workflows/lint.yml                 runs the linters and the smoke test on every push and pull request
.gitattributes, .gitignore, LICENSE
```

## Running locally

Any static server works. From the repository root:

```
python -m http.server 8000
```

or

```
npx serve
```

Then open the address it prints (http://localhost:8000 for the first one). The page must be served over HTTP: the service worker and the 3D model do not run from `file://`.

After any change to `css/`, `js/` or `index.html`:

```
npm run build
```

`npm run lint` fails when the committed output is older than its source.

## Linting

The dependencies are development-only: linters, esbuild, sharp, playwright-core. Install them once with `npm ci`, which takes the exact versions of `package-lock.json` (html-validate needs a recent Node.js: 22.22, or 24.8 and later), then:

```
npm run lint        # the three checks below, and the freshness of build/ and of the pages
npm run lint:js     # ESLint
npm run lint:css    # Stylelint on css/**/*.css
npm run lint:html   # html-validate on index.html, 404.html and mentions-legales.html
```

```
npm run smoke       # opens every page in Chrome, computer and phone: errors, missing files, overflow, menu
```

Both commands run on every push and pull request (`.github/workflows/lint.yml`).

`vendor/` is excluded from linting. The ESLint config targets ECMAScript 2021, so syntax too recent for Safari 15 is reported.

html-validate runs its recommended preset with no rule turned off. Stylelint runs `stylelint-config-standard` with no rule turned off either; `.stylelintrc.json` only adds or tunes five rules:

| Rule | Setting | Why |
|---|---|---|
| `selector-class-pattern` | kebab-case with an optional `--modifier` | the standard pattern has no syntax for modifiers |
| `selector-max-id` | `0` | ids are hooks for scripts and anchors, never for styling |
| `declaration-no-important` | on | the two exceptions (animations at rest off screen, reduced motion) carry a disable comment with their reason |
| `media-feature-range-notation` | `prefix` | the range notation, `(width <= 768px)`, needs Safari 16.4 |
| `property-no-vendor-prefix` | allows `-webkit-` on `backdrop-filter`, `mask-*`, `user-select`, `appearance`, `clip-path` | WebKit still needs these prefixes, or needed them in Safari 15 |

Three more disable comments: in `css/project-detail.css` and `css/paterr.css`, `no-descending-specificity` for selectors of different components that never match the same element; in `css/layout.css`, the colour notation rules for the two gradients of the header, which Chromium paints one level off when their colours use the modern syntax.

## Architecture notes

- One address per page (`/dessins`), each served by its own file, already showing its page: nothing waits for a script to appear. From there the site is a single-page application: `router.js` shows the matching `.page` section inside a view transition and writes the history. The former addresses (`/#dessins`) still open their page.
- Every page is its own scroll container (`overflow-y: auto` on `.page`), not the document.
- Internationalisation by dictionary: `js/i18n/dictionary.js` holds the French and English texts, applied to elements carrying `data-i18n`. The language comes from `?lang=`, then the stored choice, then the browser language, and is kept in the URL (`hreflang` alternates are declared in the head).
- Service worker caching, by kind of file: media (images, plans, fonts, PDF, 3D model) stale-while-revalidate; vendored libraries and long runs of images (`paterr-etages-v3/`) cache first, since their path carries the version; bundles cache first, since their address carries a hash of their content; pages network first, with the stored copy when offline or when the network takes more than 400 ms. Caches not listed in `sw.js` are deleted on activation; bump `VERSION` to force a full refresh.
- The viewer opens drawings and plans in a lightbox. PDF.js is injected on first use, with its integrity hash, and draws the first page of the PDF to a canvas under a pixel budget (lower on touch devices).
- `prefers-reduced-motion: reduce` is honoured in CSS and in JavaScript (`core/env.js`). The script swaps pages without a transition, shows the menu in its final state instead of animating it in, leaves the carousels paused until the visitor asks, opens the viewer without a transition and shows a still favicon. `css/reduced-motion.css` removes every CSS transition and stops the continuous animations (boiling lines, pulses, flipbook arrows); the loading spinner of the viewer keeps turning, since it reports progress. A change of the preference during the visit is followed.
- Fluidity rules, measured on a processor slowed six times without graphics card: nothing appears late (every picture has its blurred preview, films start on their poster), no work of more than 50 ms in one go, endless animations dropped off screen, boiling lines redrawn ten times a second by one clock (`sketch-idle.js`) and at rest while scrolling, no animated filter or shadow, no layer that is not needed (each one costs at every frame).
- Targets Safari 15 and later: the code avoids syntax newer than ES2021 and has fallbacks for missing APIs (for example a canvas `roundRect` check in `favicon.js`).

## Conventions

- Commit messages follow Conventional Commits, in English, with a subject of 72 characters at most. The earlier part of the history predates that convention.
- Indentation is four spaces, UTF-8, LF line endings, with a final newline (see `.editorconfig`).
- JavaScript style and bug rules are in `eslint.config.js`; functions are capped at 60 lines.
- CSS: one file per component, each opening with a one-line statement of what it covers. Class names are English kebab-case with the component as prefix (`carousel-arrow`), `--modifier` for variants (`carousel-arrow--next`), `is-` and `has-` for states set by script (`is-active`, `has-back-button`), and `js-` for hooks that carry no style. Repeated values are custom properties declared in `css/base.css`. No `@layer`, no nesting and no `:has()`, which Safari 15.0 lacks.
- Files in `vendor/` are never converted or reformatted (`.gitattributes` marks them as binary for line endings), because the scripts are checked against integrity hashes.

## Deployment

The site is published with GitHub Pages from the `main` branch, at the root of the repository. The `CNAME` file sets the custom domain `even-anc.com` and `.nojekyll` disables Jekyll processing. The host caps HTTP caching at ten minutes, which is why the service worker keeps media on the visitor's device.

## License

The source code (HTML, CSS, JavaScript and configuration files) is released under the MIT License. The content (drawings, plans, photographs, images, PDF documents and texts, in `PDF/`, `dessin/`, `photo/`, `assets/` and the other media files) is copyright Even Anicet, all rights reserved. Vendored libraries and the font keep their own licences. See [LICENSE](LICENSE).