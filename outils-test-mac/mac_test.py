# -*- coding: utf-8 -*-
"""Test Mac du portfolio (11/12/2026) : Safari et Chrome sur un vrai macOS (machine GitHub Actions).
Deux versions servies côte à côte : « matin » (avant les optimisations) et « actuel ».
Par navigateur, version et page : fluidité au repos et au défilement, temps d'affichage, erreurs, images non chargées,
captures de haut en bas (hasard fixe, animations figées) comparées au pixel entre les deux versions.
Puis la maquette 3D (chargement, glisser, rotation) et les gestes (cadre au survol, carrousel, visionneuse, film, langue).
Usage : python mac_test.py <sortie> safari,chrome   (local : NAV=playwright pour une répétition sur Chromium)."""
import json, math, os, sys, time, traceback
from PIL import Image, ImageChops

OUT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'resultats-mac'); os.makedirs(OUT, exist_ok=True)
NAVS = (sys.argv[2] if len(sys.argv) > 2 else 'safari,chrome').split(',')
TMP = os.path.join(OUT, '_captures'); os.makedirs(TMP, exist_ok=True)
VERSIONS = {'matin': 'http://127.0.0.1:8001/', 'actuel': 'http://127.0.0.1:8002/'}
PAGES = [('accueil', ''), ('projets', '#projets'), ('diplome', '#diplome'), ('projet-diplome', '#projet-diplome'),
         ('paterr', '#projet-paterr-suisse'), ('synthese', '#synthese-etudes'), ('dessins', '#dessins'),
         ('hobbies', '#hobbies'), ('contact', '#contact'), ('a-suivre', '#projet-a-suivre')]
if os.environ.get('PAGES'): PAGES = [p for p in PAGES if p[0] in os.environ['PAGES'].split(',')]
W, H = 1440, 900
MAX_ECRANS = int(os.environ.get('MAX_ECRANS', '12'))
JSONL = os.path.join(OUT, 'mac.jsonl')
def ecrire(d):
    with open(JSONL, 'a', encoding='utf-8') as f: f.write(json.dumps(d, ensure_ascii=False) + '\n')
    print(json.dumps(d, ensure_ascii=False)[:600], flush=True)

# ---------- scripts de page (fonctions, appelées avec des arguments ; une promesse est attendue) ----------
IMAGES = """function (ms, defil) { return new Promise(function (res) {
  var p = document.querySelector('.page.is-active'); var sc = (p && p.scrollHeight > p.clientHeight + 50) ? p : document.scrollingElement;
  var d = [], last = performance.now(), end = last + ms;
  function f(t) { d.push(t - last); last = t; if (defil) sc.scrollTop += 12; if (t < end) requestAnimationFrame(f); else res(d); }
  requestAnimationFrame(f); }); }"""
ETAT = """function () { var n = performance.getEntriesByType('navigation')[0] || {}; var fcp = performance.getEntriesByName('first-contentful-paint')[0];
  var p = document.querySelector('.page.is-active');
  return { load: Math.round(n.loadEventEnd || 0), fcp: fcp ? Math.round(fcp.startTime) : null, lcp: window.__p && window.__p.lcp != null ? Math.round(window.__p.lcp) : null,
    cls: window.__p ? +window.__p.cls.toFixed(3) : null, anim: document.getAnimations ? document.getAnimations().filter(function (a) { return a.playState === 'running'; }).length : null,
    hauteur: p ? p.scrollHeight : document.documentElement.scrollHeight, vh: innerHeight, vw: innerWidth, dpr: devicePixelRatio,
    classes: document.documentElement.className, erreurs: (window.__errs || []).slice(0, 15) }; }"""
DEFILER = """function (y) { delete document.hidden; var p = document.querySelector('.page.is-active'); var sc = (p && p.scrollHeight > p.clientHeight + 50) ? p : document.scrollingElement; sc.scrollTop = y; return sc.scrollTop; }"""
TROUS = """function () { return [].slice.call(document.querySelectorAll('.page.is-active img')).filter(function (i) { var r = i.getBoundingClientRect();
  return r.width > 20 && r.height > 20 && r.bottom > 0 && r.top < innerHeight && getComputedStyle(i).visibility !== 'hidden' && getComputedStyle(i).opacity !== '0' && !(i.complete && i.naturalWidth); })
  .map(function (i) { return (i.currentSrc || i.src).split('/').pop(); }).slice(0, 5); }"""
FIGER = """function () { Object.defineProperty(document, 'hidden', {configurable: true, get: function () { return true; }});
  [].forEach.call(document.querySelectorAll('[style*="animation-delay"]'), function (e) { e.style.animationDelay = ''; }); document.body.offsetWidth;
  if (document.getAnimations) document.getAnimations().forEach(function (a) { try { a.pause(); a.currentTime = 0; } catch (e) {} });
  [].forEach.call(document.querySelectorAll('video'), function (v) { try { v.pause(); v.currentTime = 0; } catch (e) {} }); return 1; }"""
GPU = """function () { var c = document.createElement('canvas'); var g = c.getContext('webgl2') || c.getContext('webgl'); if (!g) return 'aucun WebGL';
  var x = g.getExtension('WEBGL_debug_renderer_info'); return x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER); }"""
MAQ_PRETE = """function () { return new Promise(function (res) { var m = document.querySelector('[data-site-model]'); m.scrollIntoView({block: 'center'});
  var t0 = performance.now(), last = t0, d = [];
  function f(t) { d.push(t - last); last = t; if (!m.classList.contains('is-ready') && t - t0 < 60000) requestAnimationFrame(f);
    else { var q = d.slice(1).filter(function (x) { return x > 0; }); var s = q.reduce(function (a, b) { return a + b; }, 0);
      res({ pret: m.classList.contains('is-ready'), pret_s: +((t - t0) / 1000).toFixed(1), fps_pendant: +(1000 * q.length / Math.max(1, s)).toFixed(1), pire_image_ms: Math.round(Math.max.apply(null, q.concat([0]))) }); } }
  requestAnimationFrame(f); }); }"""
DEPART = """function () { window.__f = []; window.__run = true; var last = performance.now();
  function f(t) { window.__f.push(t - last); last = t; if (window.__run) requestAnimationFrame(f); } requestAnimationFrame(f); return 1; }"""
TOILE = """function () { var c = document.querySelector('[data-site-model] canvas'); if (!c) return {canvas: false};
  var s = document.createElement('canvas'); s.width = 160; s.height = Math.round(160 * c.height / c.width); var g = s.getContext('2d'); g.drawImage(c, 0, 0, s.width, s.height);
  var d = g.getImageData(0, 0, s.width, s.height).data, n = 0; for (var i = 0; i < d.length; i += 4) if (d[i + 3] > 0 && (d[i] + d[i + 1] + d[i + 2]) > 90) n++;
  var b = document.querySelector('[data-site-model] [aria-pressed]');
  return {pixels_dessines_pct: +(100 * n / (d.length / 4)).toFixed(1), rapport_pixels: +(c.width / c.clientWidth).toFixed(2), taille: c.width + 'x' + c.height,
    rotation_active: b ? b.getAttribute('aria-pressed') : null, classes: document.documentElement.className, png: c.toDataURL('image/png')}; }"""
ARRET = """function () { window.__run = false; return window.__f; }"""

APPAR = """function (ms) { return new Promise(function (res) {
  var p = document.querySelector('.page.is-active'); var sc = (p && p.scrollHeight > p.clientHeight + 50) ? p : document.scrollingElement;
  var imgs = Array.prototype.slice.call((p || document).querySelectorAll('img')), info = imgs.map(function () { return null; });
  var d = [], rev = [], last = performance.now(), t0 = last, end = last + ms, tw = 0, y0 = sc.scrollTop, lenis = true, ev = [], lentes = [];
  function nm(e) { return e.tagName.toLowerCase() + '.' + String(e.className.baseVal != null ? e.className.baseVal : e.className).trim().split(/\s+/).filter(function (c) { return c !== 'is-idle'; }).slice(0, 2).join('.'); }
  var mo = new MutationObserver(function (l) { var n = performance.now(); l.forEach(function (m) { var on = m.target.classList.contains('is-idle'); if (!on !== !(m.oldValue || '').match(/\bis-idle\b/)) ev.push([n, (on ? 'pause ' : 'reprise ') + nm(m.target)]);
    else ev.push([n, 'classe ' + nm(m.target) + ' ' + (m.target.className.baseVal != null ? m.target.className.baseVal : m.target.className).replace(m.oldValue || '', '').trim().slice(0, 30)]); }); });
  mo.observe(p || document.body, {subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true});
  ['play', 'playing', 'loadeddata', 'load'].forEach(function (k) { document.addEventListener(k, function (e) { if (e.target && e.target.tagName) ev.push([performance.now(), k + ' ' + nm(e.target) + ' ' + String(e.target.currentSrc || '').split('/').pop().slice(0, 30)]); }, true); });
  function visible(i) { var r = i.getBoundingClientRect(); if (!(r.width > 20 && r.height > 20 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth)) return false;
    var x = Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 1), y = Math.min(Math.max(r.top + r.height / 2, 1), innerHeight - 1), e = document.elementFromPoint(x, y);
    return !!e && (e === i || i.contains(e) || (e.contains(i) && getComputedStyle(i).opacity !== '0' && getComputedStyle(i).visibility !== 'hidden')); }
  function f(t) {
    var dt = t - last; d.push(dt); if (dt > 50) lentes.push([t - dt, t, Math.round(dt)]); last = t;
    if (t - tw > 50) { tw = t; var el = document.elementFromPoint(innerWidth / 2, innerHeight / 2) || sc;
      el.dispatchEvent(new WheelEvent('wheel', {deltaY: 80, deltaMode: 0, bubbles: true, cancelable: true, clientX: innerWidth / 2, clientY: innerHeight / 2})); }
    if (t - t0 > 400 && sc.scrollTop === y0) lenis = false;
    if (!lenis) sc.scrollTop += dt * 1.6;
    var anim = document.getAnimations().some(function (a) { return a.playState === 'running' && (a instanceof CSSTransition) && /opacity|transform/.test(a.transitionProperty); });
    if (anim) rev.push(dt);
    imgs.forEach(function (i, k) { if (info[k] || !visible(i)) return; var o = info[k] = {e: t, pret: null, n: String(i.currentSrc || i.src).split('/').pop().slice(0, 40) + (i.hasAttribute('data-stay-lazy') ? ' (stay)' : '') + ' ' + i.loading}; ev.push([t, 'entre ' + String(i.currentSrc || i.src).split('/').pop().slice(0, 30)]);
      var go = function () { (i.decode ? i.decode() : Promise.resolve()).then(function () { o.pret = performance.now(); }, function () { o.pret = -1; }); };
      if (i.complete) go(); else { i.addEventListener('load', go, {once: true}); i.addEventListener('error', function () { o.pret = -1; }, {once: true}); } });
    if (t < end && sc.scrollTop + sc.clientHeight < sc.scrollHeight - 2) requestAnimationFrame(f);
    else setTimeout(function () { var del = info.filter(function (o) { return o && o.pret !== -1; }).map(function (o) { return o.pret === null ? 9999 : Math.max(0, o.pret - o.e); });
      mo.disconnect(); var cause = lentes.map(function (l) { return [l[2], ev.filter(function (e) { return e[0] >= l[0] - 20 && e[0] <= l[1]; }).map(function (e) { return e[1]; }).slice(0, 8)]; });
      var tard = info.filter(function (o) { return o && (o.pret === null || o.pret - o.e > 300); }).map(function (o) { return o.n + ' ' + (o.pret === null ? 'jamais' : Math.round(o.pret - o.e)); }).slice(0, 12);
      res({tard: tard, d: d, rev: rev, del: del, lenis: lenis, parcouru: sc.scrollTop - y0, causes: cause}); }, 1500);
  }
  requestAnimationFrame(f); }); }"""

def resume_delais(v):
    s = sorted(v) or [0]; q = lambda x: round(s[min(len(s) - 1, int(len(s) * x))])
    return {'images': len(v), 'med_ms': q(0.5), 'p90_ms': q(0.9), 'max_ms': round(s[-1]), 'plus_100ms': sum(1 for x in v if x > 100), 'plus_300ms': sum(1 for x in v if x > 300)}

def apparitions(nav, navnom, v, route):
    ouvrir(nav, v, route); r = nav.js(APPAR, 6000)
    return {'defil': stats(r['d']), 'pendant_apparitions': stats(r['rev']), 'images': resume_delais(r['del']), 'lenis': r['lenis'], 'parcouru': round(r['parcouru']), 'causes': r.get('causes', [])[:25], 'tard': r.get('tard', []), 'erreurs': nav.js(ETAT)['erreurs']}

def stats(d):
    d = [x for x in (d or [])[1:] if x > 0]
    if not d: return None
    s = sorted(d); p95 = s[max(0, int(len(s) * 0.95) - 1)]
    return {'fps': round(1000 * len(d) / max(sum(d), 1), 1), 'p95_ms': round(p95, 1), 'pire_ms': round(max(d), 1), 'lentes': sum(1 for x in d if x > 50)}

# ---------- pilotes : Selenium (Mac) ou Playwright (répétition locale) ----------
class Selenium:
    def __init__(self, nom):
        from selenium import webdriver
        if nom == 'safari': self.d = webdriver.Safari()
        elif nom == 'firefox':
            o = webdriver.FirefoxOptions(); o.set_preference('ui.prefersReducedMotion', 0); self.d = webdriver.Firefox(options=o)
        else:
            o = webdriver.ChromeOptions(); o.add_argument('--mute-audio'); o.add_argument('--force-prefers-no-reduced-motion')
            if nom == 'chrome2x': o.add_argument('--force-device-scale-factor=2')   # écran Retina, comme un MacBook; o.add_argument('--no-first-run'); o.add_argument('--autoplay-policy=no-user-gesture-required')
            self.d = webdriver.Chrome(options=o)
        self.d.set_script_timeout(120); self.d.set_page_load_timeout(120)
        self.d.set_window_size(W, H + 120)
        iw, ih = self.js('function () { return [innerWidth, innerHeight]; }'); self.d.set_window_size(W + (W - iw), H + 120 + (H - ih))
    def version(self):
        c = self.d.capabilities; return f"{c.get('browserName')} {c.get('browserVersion')} / {c.get('platformName')}"
    def aller(self, url): self.d.get(url)
    def js(self, fn, *a): return self.d.execute_script('return (' + fn + ').apply(null, arguments);', *a)
    def capture(self, p): self.d.save_screenshot(p)
    def capture_el(self, css, p): self.d.find_element('css selector', css).screenshot(p)
    def _el(self, css): return self.d.find_element('css selector', css)
    def survol(self, css):
        from selenium.webdriver.common.action_chains import ActionChains
        ActionChains(self.d).move_to_element(self._el(css)).perform()
    def clic(self, css):
        from selenium.webdriver.common.action_chains import ActionChains
        try: ActionChains(self.d).move_to_element(self._el(css)).click().perform()
        except Exception: self.d.execute_script('arguments[0].click()', self._el(css))
    def glisser(self, css, pas):
        from selenium.webdriver.common.action_chains import ActionChains
        a = ActionChains(self.d).move_to_element(self._el(css)).click_and_hold()
        for dx in pas: a = a.move_by_offset(dx, 0).pause(0.05 if abs(dx) > 20 else 0.016)
        a.release().perform()
    def touche(self, k):
        from selenium.webdriver.common.keys import Keys
        from selenium.webdriver.common.action_chains import ActionChains
        ActionChains(self.d).send_keys(getattr(Keys, k.upper())).perform()
    def fin(self): self.d.quit()

class Playwright:
    def __init__(self, nom):
        from playwright.sync_api import sync_playwright
        self.p = sync_playwright().start(); self.b = getattr(self.p, os.environ.get('PW_MOTEUR', 'chromium')).launch(args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] if os.environ.get('PW_GPU') else [])
        self.pg = self.b.new_context(**(dict(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True) if os.environ.get('PW_TEL') else dict(viewport={'width': W, 'height': H}))).new_page()
    def version(self): return 'playwright ' + self.b.version
    def aller(self, url): self.pg.goto(url, wait_until='load')
    def js(self, fn, *a): return self.pg.evaluate('a => (' + fn + ').apply(null, a)', list(a))
    def capture(self, p): self.pg.screenshot(path=p)
    def capture_el(self, css, p): self.pg.locator(css).first.screenshot(path=p)
    def _c(self, css): b = self.pg.locator(css).first.bounding_box(); return b['x'] + b['width'] / 2, b['y'] + b['height'] / 2
    def survol(self, css): self.pg.mouse.move(*self._c(css), steps=4)
    def clic(self, css):
        try: self.pg.locator(css).first.click(timeout=5000)
        except Exception: self.pg.locator(css).first.evaluate('e => e.click()')
    def glisser(self, css, pas):
        x, y = self._c(css); self.pg.mouse.move(x, y); self.pg.mouse.down()
        for dx in pas: x += dx; self.pg.mouse.move(x, y, steps=2); self.pg.wait_for_timeout(50)
        self.pg.mouse.up()
    def touche(self, k): self.pg.keyboard.press(k.capitalize() if k != 'escape' else 'Escape')
    def fin(self): self.b.close(); self.p.stop()

def pilote(nom): return Playwright(nom) if os.environ.get('NAV') == 'playwright' else Selenium(nom)
n_url = [0]
def ouvrir(nav, v, route):
    n_url[0] += 1; nav.aller(f'{VERSIONS[v]}?n={n_url[0]}{route}'); time.sleep(2.5)

# ---------- essais ----------
def page(nav, navnom, v, nom, route):
    ouvrir(nav, v, route)
    e0 = nav.js(ETAT)   # temps d'affichage lus avant tout défilement (un défilement par script ne fige pas le LCP)
    r = {'repos': stats(nav.js(IMAGES, 3000, False)), 'defil': stats(nav.js(IMAGES, 4000, True))}
    nav.js(DEFILER, 0); time.sleep(1)
    e = nav.js(ETAT); r.update(e); r.update(load=e0['load'], fcp=e0['fcp'], lcp=e0['lcp'])
    n = max(1, min(MAX_ECRANS, math.ceil(e['hauteur'] / e['vh']))); trous = {}
    for i in range(n):
        nav.js(DEFILER, i * e['vh']); time.sleep(1.3)
        t = nav.js(TROUS)
        if t: trous[i] = t
        nav.js(FIGER); time.sleep(0.15)
        nav.capture(os.path.join(TMP, f'{navnom}_{nom}_{i:02d}_{v}.png'))
    r['ecrans'] = n; r['trous'] = trous; r['erreurs'] = nav.js(ETAT)['erreurs']
    return r

def ecart(a, c):
    A_, C_ = Image.open(a).convert('RGB'), Image.open(c).convert('RGB')
    if A_.size != C_.size: return 100.0
    h = ImageChops.difference(A_, C_).convert('L').histogram(); return round(100 * sum(h[25:]) / sum(h), 2)

def maquette(nav, navnom, v):
    ouvrir(nav, v, '#projet-diplome')
    r = nav.js(MAQ_PRETE); time.sleep(1)
    nav.js(DEPART); nav.glisser('.site-model-stage', [30, 30, 30, 30, -30, -30, -30, -30] * 4); r['glisser'] = stats(nav.js(ARRET))
    try:
        d0 = nav.js("function () { var s = document.querySelector('.site-model-stage'); window.__pm = 0; if (!window.__pmOk) { s.addEventListener('pointermove', function () { window.__pm++; }); window.__pmOk = 1; } return [window.__dessins, performance.now(), s.getAttribute('aria-valuenow')]; }")
        nav.glisser('.site-model-stage', [12] * 40 + [-12] * 20)
        d1 = nav.js("function () { return [window.__dessins, performance.now(), document.querySelector('.site-model-stage').getAttribute('aria-valuenow'), window.__pm, document.querySelector('[data-site-model]').className]; }")
        r['images_3d_par_s_en_glissant'] = round(1000 * (d1[0] - d0[0]) / max(1, d1[1] - d0[1]), 1)
        r['cap_avant_apres'] = [d0[2], d1[2]]; r['mouvements_recus'] = d1[3]; r['classes_maquette'] = d1[4]
    except Exception as e: r['glisser_fin'] = 'échec ' + str(e).split(chr(10))[0][:150]
    nav.js(DEPART); time.sleep(4); r['rotation'] = stats(nav.js(ARRET))
    try: nav.capture_el('.site-model-stage', os.path.join(OUT, f'maquette_{navnom}_{v}.png'))
    except Exception as e: r['capture'] = str(e)[:100]
    try:
        x = nav.js(TOILE)
        if x.get('png'):
            import base64; open(os.path.join(OUT, f'maquette_toile_{navnom}_{v}.png'), 'wb').write(base64.b64decode(x.pop('png').split(',', 1)[1]))
        r['toile'] = x
    except Exception as e: r['toile'] = 'échec ' + str(e).split(chr(10))[0][:150]
    try:
        nav.clic('.site-model-drop'); time.sleep(3.5)
        r['descente_posee'] = nav.js("function () { var x = document.querySelector('.site-model-rail'); return !!x && x.classList.contains('is-landed'); }")
        nav.capture_el('.site-model-stage', os.path.join(OUT, f'maquette_vue_site_{navnom}_{v}.png'))
    except Exception as e: r['descente'] = 'échec ' + str(e)[:120]
    r['erreurs'] = nav.js(ETAT)['erreurs']; return r

def carnet(nav, navnom, v):
    ouvrir(nav, v, '')
    nav.js("function () { document.querySelector('#notebook-section').scrollIntoView({block: 'center'}); return 1; }"); time.sleep(4)
    r = {'image': nav.js("function () { var f = getComputedStyle(document.querySelector('.notebook-sheet')).backgroundImage; return f.indexOf('blob:') >= 0 ? 'png' : (f.indexOf('svg') >= 0 ? 'svg' : f.slice(0, 30)); }")}
    nav.js(DEPART)
    for _ in range(4):
        nav.survol('#notebook-section .notebook-inner'); time.sleep(1.2); nav.survol('.site-header'); time.sleep(1.2)
    r['survol'] = stats(nav.js(ARRET))
    r['defil'] = stats(nav.js(IMAGES, 3000, True)); r['erreurs'] = nav.js(ETAT)['erreurs']
    return r

def gestes(nav, navnom, v):
    r = {}
    def essai(nom, f):
        try: r[nom] = f()
        except Exception as e: r[nom] = 'échec ' + str(e).split('\n')[0][:150]
    def cadre():
        ouvrir(nav, v, '#projets')
        nav.js("function () { var s = document.querySelector('.page.is-active .sketch-rect-svg'); var c = s.closest('a, button, figure, article, li') || s.parentElement; c.setAttribute('data-test-cible', ''); c.scrollIntoView({block: 'center'}); return 1; }"); time.sleep(0.8)
        nav.survol('[data-test-cible]'); time.sleep(1.5)
        x = nav.js("function () { var s = document.querySelector('.page.is-active .sketch-rect-svg'); var p = s.querySelector('.sketch-rect-path') || s.querySelector('path'); return {svg: getComputedStyle(s).opacity, trait: p ? getComputedStyle(p).strokeDashoffset : null}; }")
        nav.capture(os.path.join(OUT, f'geste_cadre_{navnom}_{v}.png')); return x
    def carrousel():
        ouvrir(nav, v, '#synthese-etudes')
        a = nav.js("function () { var c = document.querySelector('.page.is-active .carousel'); c.scrollIntoView({block: 'center'}); return [].slice.call(c.querySelectorAll('.carousel-slide')).findIndex(function (s) { return s.classList.contains('is-active'); }); }")
        time.sleep(0.8); nav.clic('.page.is-active .carousel .carousel-arrow:last-of-type'); time.sleep(1.2)
        b = nav.js("function () { return [].slice.call(document.querySelector('.page.is-active .carousel').querySelectorAll('.carousel-slide')).findIndex(function (s) { return s.classList.contains('is-active'); }); }")
        return [a, b]
    def visionneuse():
        ouvrir(nav, v, '#projet-diplome')
        nav.js("function () { document.querySelector('.page.is-active .js-pdf-source').scrollIntoView({block: 'center'}); return 1; }"); time.sleep(1.5)
        nav.clic('.page.is-active .js-pdf-source')
        for _ in range(20):
            time.sleep(0.5)
            if nav.js("function () { var i = document.querySelector('#lightbox img'); return !!(i && i.complete && i.naturalWidth); }"): break
        time.sleep(0.8)
        x0 = nav.js("function () { var l = document.getElementById('lightbox'); return [].slice.call(l.querySelectorAll('img, canvas, iframe, object, embed, picture, .lightbox-image, [class*=stage]')).slice(0, 8).map(function (e) { var r = e.getBoundingClientRect(); return e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0] + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + (e.src ? ' ' + String(e.currentSrc || e.src).split('/').pop().slice(0, 40) : '') + (e.tagName === 'IMG' ? ' ok=' + (e.complete && e.naturalWidth > 0) : ''); }); }")
        x = nav.js("function () { var l = document.getElementById('lightbox'); var s = getComputedStyle(l); var i = l.querySelector('img'); return {visible: s.visibility, opacite: s.opacity, image: !!(i && i.complete && i.naturalWidth) || !!l.querySelector('canvas'), src: i ? (i.currentSrc || i.src).split('/').pop() : null, taille: i ? i.naturalWidth + 'x' + i.naturalHeight : null}; }")
        x['contenu'] = x0; x['erreurs'] = nav.js(ETAT)['erreurs']
        nav.capture(os.path.join(OUT, f'geste_visionneuse_{navnom}_{v}.png')); nav.touche('escape'); time.sleep(1); return x
    def film():
        ouvrir(nav, v, '')
        nav.clic('.page.is-active .film-preview'); time.sleep(1.5)
        if nav.js("function () { var s = document.querySelector('.film-player-start'); return !!s && s.offsetParent !== null; }"): nav.clic('.film-player-start')
        time.sleep(3)
        x = nav.js("""function () { var p = document.querySelector('.film-player'); var v = p.querySelector('video'); return {ouvert: p.classList.contains('is-open'), en_lecture: v ? (!v.paused && v.currentTime > 0) : null, temps: v ? +v.currentTime.toFixed(1) : null,
          pret: v ? v.readyState : null, reseau: v ? v.networkState : null, erreur: v && v.error ? v.error.code + ' ' + v.error.message : null, source: v ? (v.currentSrc || '').split('/').pop() : null,
          largeur: v ? v.videoWidth : null}; }""")
        if not x.get('en_lecture'):
            x['essai_lecture'] = nav.js("function () { var v = document.querySelector('.film-player video'); if (!v) return 'pas de vidéo'; v.muted = true; return v.play().then(function () { return new Promise(function (r) { setTimeout(function () { r('lecture muette ok, temps ' + v.currentTime.toFixed(1)); }, 2000); }); }, function (e) { return 'refus : ' + e.name + ' ' + e.message; }); }")
        nav.capture(os.path.join(OUT, f'geste_film_{navnom}_{v}.png')); nav.touche('escape'); time.sleep(1); return x
    def langue():
        ouvrir(nav, v, ''); nav.clic('.lang-btn:last-of-type'); time.sleep(1)
        return nav.js("function () { return document.documentElement.lang + ' | ' + ((document.querySelector('.page.is-active h2, .page.is-active h1') || {}).textContent || '').trim().slice(0, 40); }")
    for nom, f in (('cadre_survol', cadre), ('carrousel', carrousel), ('visionneuse', visionneuse), ('film', film), ('langue', langue)): essai(nom, f)
    try: r['erreurs'] = nav.js(ETAT)['erreurs']
    except Exception: pass
    return r

# Les traits dessinés à la main bougent-ils ? Poses différentes vues en 1,5 s (filtre, ou trait visible du cadre rouge).
BOUILLIR = """function (sel) { return new Promise(function (res) { var e = document.querySelector(sel); if (!e) return res('absent'); e.scrollIntoView({block: 'center'});
  var t0 = performance.now(), vus = {}, n = 0, prev = null, chg = 0;
  function pose() { if (e.matches('.sketch-rect-svg')) return [].map.call(e.querySelectorAll('.sketch-rect-take'), function (x) { return getComputedStyle(x).opacity + getComputedStyle(x).visibility; }).join('|'); return getComputedStyle(e).filter + getComputedStyle(e).opacity; }
  setTimeout(function () { t0 = performance.now(); (function f() { var p = pose(); vus[p] = 1; n++; if (prev !== null && p !== prev) chg++; prev = p; if (performance.now() - t0 < 1500) requestAnimationFrame(f); else res({poses: Object.keys(vus).length, changements_par_s: Math.round(chg / 1.5), exemple: Object.keys(vus).map(function (x) { return x.slice(0, 40); })}); })(); }, 700); }); }"""
CADRE = """function () { return new Promise(function (res) { var it = document.querySelector('.page.is-active .patchwork-item'), e = it.querySelector('.sketch-rect-svg'), t = [].slice.call(e.querySelectorAll('.sketch-rect-take'));
  var t0 = performance.now(), vus = {}, prev = null, chg = 0, survol = 0, n = 0, op = {};
  (function f() { n++; if (it.matches(':hover')) survol++; op[getComputedStyle(e).opacity] = 1;
    var p = t.map(function (x) { return getComputedStyle(x).opacity; }).join('|'); vus[p] = 1; if (prev !== null && p !== prev) chg++; prev = p;
    if (performance.now() - t0 < 1500) requestAnimationFrame(f); else res({poses: Object.keys(vus).length, changements_par_s: Math.round(chg / 1.5), survole_pct: Math.round(100 * survol / n), opacites: Object.keys(op).slice(0, 4), delais: t.map(function (x) { return x.style.animationDelay; }), idle: e.classList.contains('is-idle')}); })(); }); }"""
def bouillir(nav, navnom, v):
    r = {}
    for nom, route, sel in (('logo', '', '.hero-logo'), ('raccourci', '', '.projects-shortcut-hint-text'), ('titre', '#projets', '.page.is-active .page-heading'), ('fleche', '#projets', '.page.is-active .page-next-arrow path')):
        ouvrir(nav, v, route); r[nom] = nav.js(BOUILLIR, sel)
    ouvrir(nav, v, '#projets')
    nav.js("function () { document.querySelector('.page.is-active .patchwork-item').scrollIntoView({block: 'center'}); return 1; }"); time.sleep(1)
    for essai in range(3):
        try: nav.survol('.page.is-active .patchwork-item' if essai else '.page.is-active .patchwork-item .sketch-rect-svg')
        except Exception as e: r[f'survol_{essai}'] = 'échec ' + str(e)[:60]
        if essai == 2: nav.js("function () { var i = document.querySelector('.page.is-active .patchwork-item'); [i].concat([].slice.call(i.querySelectorAll('.frame-wrap'))).forEach(function (x) { if (x.matches('.frame-wrap')) x.classList.add('is-tracing'); }); var s = i.querySelector('.sketch-rect-svg'); s.style.opacity = '1'; return 1; }")
        time.sleep(1.2)
        r[f'cadre_rouge_{essai}'] = nav.js(CADRE); nav.capture(os.path.join(OUT, f'cadre_{navnom}_{v}_{essai}.png'))
    return r

# Retour du navigateur : le film et la visionneuse se ferment, la page suit.
def repos(nav, navnom, v):
    r = {}
    for nom, route in (('accueil', ''), ('projets', '#projets'), ('paterr', '#projet-paterr-suisse')):
        ouvrir(nav, v, route); time.sleep(4)
        nav.d.execute_cdp_cmd('Performance.enable', {}); nav.d.execute_cdp_cmd('Emulation.setCPUThrottlingRate', {'rate': 6}); time.sleep(1)
        lire = lambda: {m['name']: m['value'] for m in nav.d.execute_cdp_cmd('Performance.getMetrics', {})['metrics']}
        a = lire(); time.sleep(6); b = lire(); nav.d.execute_cdp_cmd('Emulation.setCPUThrottlingRate', {'rate': 1}); dt = b['Timestamp'] - a['Timestamp']
        r[nom] = {k: round(100 * (b[k] - a[k]) / dt, 1) for k in ('TaskDuration', 'RecalcStyleDuration', 'LayoutDuration', 'ScriptDuration')}
    return r

def retour(nav, navnom, v):
    ouvrir(nav, v, '#projets'); nav.js("function () { document.querySelector('.page.is-active [data-target=drawings]').click(); return 1; }"); time.sleep(2)
    nav.clic('.page.is-active .drawing-item .frame-wrap'); time.sleep(2)
    L = "function () { return document.getElementById('lightbox').getAttribute('aria-hidden') + ' ' + (document.querySelector('.page.is-active') || {}).id; }"
    a = nav.js(L); nav.js("function () { history.back(); return 1; }"); time.sleep(2); return {'ouverte': a, 'apres_retour': nav.js(L), 'erreurs': nav.js(ETAT)['erreurs']}

if __name__ == '__main__':
    for spec in NAVS:
        navnom, _, seul = spec.partition(':')
        if seul: os.environ['SEULEMENT'] = seul.replace('+', ',')
        try: nav = pilote(navnom)
        except Exception as e: ecrire({'nom': f'{navnom}-demarrage', 'echec': traceback.format_exc()[-800:]}); continue
        try:
            ouvrir(nav, 'actuel', '')
            ecrire({'nom': f'{navnom}-machine', 'navigateur': nav.version(), 'webgl': nav.js(GPU), 'anim_reduites': nav.js("function () { return matchMedia('(prefers-reduced-motion: reduce)').matches; }"), 'etat': nav.js(ETAT)})
            SEULEMENT = os.environ.get('SEULEMENT', 'pages,maquette,gestes').split(',')
            for nom, route in (PAGES if 'pages' in SEULEMENT else []):
                res = {}
                for v in VERSIONS:
                    try: res[v] = page(nav, navnom, v, nom, route)
                    except Exception as e: res[v] = {'echec': str(e).split('\n')[0][:300]}
                n = min(res['matin'].get('ecrans', 0), res['actuel'].get('ecrans', 0)); ec = []
                for i in range(n):
                    a, c = (os.path.join(TMP, f'{navnom}_{nom}_{i:02d}_{x}.png') for x in ('matin', 'actuel'))
                    pct = ecart(a, c); ec.append(pct)
                    if pct > 0.5 or i == 0:
                        A_ = Image.open(a); Wd = Image.new('RGB', (A_.width * 2 + 10, A_.height), 'red'); Wd.paste(A_, (0, 0)); Wd.paste(Image.open(c), (A_.width + 10, 0))
                        Wd = Wd.resize((Wd.width // 2, Wd.height // 2)); Wd.save(os.path.join(OUT, f'{"ECART_" if pct > 0.5 else "debut_"}{navnom}_{nom}_{i:02d}.jpg'), quality=80)
                ecrire({'nom': f'{navnom}-{nom}', 'ecart_pct': ec, **{v: res[v] for v in VERSIONS}})
            for k in (range(int(os.environ.get('MAQ_REPET', '1'))) if 'maquette' in SEULEMENT else []):
              for v in VERSIONS:
                try: ecrire({'nom': f'{navnom}-maquette-{v}-{k}', **maquette(nav, navnom, v)})
                except Exception as e: ecrire({'nom': f'{navnom}-maquette-{v}-{k}', 'echec': str(e).split(chr(10))[0][:300]})
            for k in (range(2) if 'carnet' in SEULEMENT else []):
                for v in VERSIONS:
                    try: ecrire({'nom': f'{navnom}-carnet-{v}-{k}', **carnet(nav, navnom, v)})
                    except Exception as e: ecrire({'nom': f'{navnom}-carnet-{v}-{k}', 'echec': str(e).split(chr(10))[0][:300]})
            for k in (range(int(os.environ.get('REPET_DEBUT', '0')), int(os.environ.get('REPET_DEBUT', '0')) + int(os.environ.get('REPET', '2'))) if 'apparitions' in SEULEMENT else []):
                for nom, route in PAGES:
                    res = {}
                    for v in VERSIONS:
                        try: res[v] = apparitions(nav, navnom, v, route)
                        except Exception as e: res[v] = {'echec': str(e).split(chr(10))[0][:300]}
                    ecrire({'nom': f'{navnom}-apparitions-{nom}-{k}', **res})
            for essai_nom, fn in (('bouillir', bouillir), ('retour', retour), ('repos', repos)):
                for v in (VERSIONS if essai_nom in SEULEMENT else []):
                    try: ecrire({'nom': f'{navnom}-{essai_nom}-{v}', **fn(nav, navnom, v)})
                    except Exception as e: ecrire({'nom': f'{navnom}-{essai_nom}-{v}', 'echec': str(e).split(chr(10))[0][:300]})
            for v in (VERSIONS if 'gestes' in SEULEMENT else []):
                try: ecrire({'nom': f'{navnom}-gestes-{v}', **gestes(nav, navnom, v)})
                except Exception as e: ecrire({'nom': f'{navnom}-gestes-{v}', 'echec': str(e).split(chr(10))[0][:300]})
        except Exception: ecrire({'nom': f'{navnom}-echec', 'trace': traceback.format_exc()[-800:]})
        finally:
            try: nav.fin()
            except Exception: pass
