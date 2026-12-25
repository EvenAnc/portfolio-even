// Visits through a personal link (?c=CODE) only; an ordinary visitor triggers nothing. Sends the code, what was looked at and for
// how long, and the kind of device. Never an IP address nor a cookie. Explained in mentions-legales.html, with a way to refuse.
(() => {
    const TARGET = 'https://liens.even-anc.com/v';
    const FIRST_SEND_S = 3;
    const SEND_EVERY_S = 15;
    // Without a gesture for this long, the visitor has probably left the screen: the clock stops.
    const IDLE_S = 60;
    // A heading above this share of the window names the part being looked at.
    const READING_LINE = 0.6;
    const MAX_PLACES = 60;
    const CLICKS = {
        email: '.js-copy-email, a[href^="mailto:"]',
        linkedin: 'a[href*="linkedin.com/"]',
        instagram: 'a[href*="instagram.com/"]',
        carte: '[class*="paterr-map"]',
        etages: '.floor-descent',
        maquette: '.site-model-polaroid',
        image: '.ba-full-btn',
    };

    // "?suivi=non": this device is never counted again. The legal notice links to the plain address, without a referrer, so the code is forgotten.
    function isRefused() {
        try {
            if (/[?&]suivi=non\b/.test(location.search)) localStorage.setItem('suivi', 'non');
            return localStorage.getItem('suivi') === 'non';
        } catch {
            return false;
        }
    }

    // The code stays in the address, so that a copied link remains personal. Mail filters may change its case or encode the "=".
    function readCode() {
        const inAddress = location.search.match(/[?&]c(?:=|%3d)([a-z2-7]{10})(?![a-z0-9])/i)?.[1].toUpperCase() || '';
        try {
            // Kept for the way back from the legal notice; a site opened anew without a code is an ordinary visit.
            if (inAddress) sessionStorage.setItem('c', inAddress);
            else if (!document.referrer.startsWith(location.origin)) sessionStorage.removeItem('c');
            const kept = inAddress || sessionStorage.getItem('c') || '';
            // Back in the address too, so that a link copied after the legal notice is still personal.
            if (kept && !inAddress) history.replaceState(history.state, '', `${location.pathname}?c=${kept}${location.search.replace('?', '&')}${location.hash}`);
            return kept;
        } catch {
            return inAddress;
        }
    }

    const code = isRefused() ? '' : readCode();
    if (!/^[A-Z2-7]{10}$/.test(code)) return;

    const visit = Array.from(crypto.getRandomValues(new Uint8Array(12)), x => (x % 36).toString(36)).join('');
    const places = {};
    const depths = {};
    const facts = {};
    let seconds = 0;
    let gestures = 0;
    let idle = 0;
    let hasMoved = false;
    let lastSent = '';

    const count = name => { facts[name] = Math.min((facts[name] || 0) + 1, 9999); };

    function pageName() {
        const slug = location.hash.slice(1) || location.pathname.split('/').pop().replace(/\.html$/, '');
        return /^[a-z0-9-]{1,30}$/.test(slug) ? slug : 'accueil';
    }

    // Last heading passed on the page: a project of the studies, a part of a project.
    function partName(pageEl) {
        const line = window.innerHeight * READING_LINE;
        const contact = pageEl.querySelector('#home-contact');
        if (contact && contact.getBoundingClientRect().top < line) return 'contact';
        let name = '';
        pageEl.querySelectorAll('h3[data-i18n]').forEach(heading => {
            const box = heading.getBoundingClientRect();
            if (box.height && box.top < line) name = heading.dataset.i18n;
        });
        return name;
    }

    function isFilmPlaying() {
        const film = document.querySelector('.film-player-video');
        return Boolean(film && film.currentTime > 0 && !film.paused);
    }

    function send() {
        if (seconds < FIRST_SEND_S) return;
        const state = JSON.stringify({ s: seconds, g: gestures, p: places, d: depths, f: facts });
        if (state === lastSent) return;
        lastSent = state;
        let from = '';
        try { from = new URL(document.referrer).hostname; } catch { /* opened from a mail program: no origin */ }
        const body = JSON.stringify({
            v: 2, c: code, n: visit, ...JSON.parse(state),
            e: `${screen.width}x${screen.height}`,
            l: (navigator.language || '').slice(0, 12),
            t: navigator.maxTouchPoints || 0,
            o: from === location.hostname ? '' : from.slice(0, 80),
            a: document.documentElement.lang === 'en' ? 'en' : 'fr',
            w: navigator.webdriver ? 1 : 0,
        });
        if (!navigator.sendBeacon?.(TARGET, body)) {
            fetch(TARGET, { method: 'POST', body, keepalive: true }).catch(() => {});
        }
    }

    function tick() {
        if (document.visibilityState !== 'visible') return;
        const film = isFilmPlaying();
        if (hasMoved) gestures++;
        idle = hasMoved || film ? 0 : idle + 1;
        hasMoved = false;
        if (idle > IDLE_S) return;
        seconds++;
        if (film) count('film');
        const pageEl = document.querySelector('.page.is-active');
        if (pageEl) {
            const page = pageName();
            const part = partName(pageEl);
            const place = part ? `${page}/${part}` : page;
            if (place in places || Object.keys(places).length < MAX_PLACES) places[place] = (places[place] || 0) + 1;
            const hidden = pageEl.scrollHeight - pageEl.clientHeight;
            const depth = hidden > 0 ? Math.min(100, Math.round(pageEl.scrollTop / hidden * 100)) : 100;
            depths[page] = Math.max(depths[page] || 0, depth);
        }
        if (seconds === FIRST_SEND_S || seconds % SEND_EVERY_S === 0) send();
    }

    ['pointerdown', 'pointermove', 'wheel', 'touchmove', 'keydown'].forEach(name => {
        addEventListener(name, event => { if (event.isTrusted) hasMoved = true; }, { capture: true, passive: true });
    });
    document.addEventListener('click', event => {
        Object.keys(CLICKS).forEach(name => { if (event.target.closest?.(CLICKS[name])) count(name); });
    }, true);
    document.getElementById('contact-form')?.addEventListener('submit', () => count('formulaire'));
    const lightbox = document.getElementById('lightbox');
    if (lightbox) {
        new MutationObserver(() => { if (lightbox.getAttribute('aria-hidden') === 'false') count('image'); })
            .observe(lightbox, { attributeFilter: ['aria-hidden'] });
    }
    setInterval(tick, 1000);
    addEventListener('pagehide', send);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') send(); });
})();
