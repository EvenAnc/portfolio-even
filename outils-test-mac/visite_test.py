# Suivi des visites (js/visite.js) avec la version fusionnée, dans les trois moteurs.
# liens.even-anc.com pointe vers cette machine (/etc/hosts) : aucune vraie visite n'est comptée.
import json, os, sys, time, traceback
from playwright.sync_api import sync_playwright
BASE, OUT, CODE = 'http://127.0.0.1:8002', sys.argv[1], 'ABCDEFGH23'
os.makedirs(OUT, exist_ok=True)
INIT = """
window.__env = []; window.__csp = []; window.__reel = [];
addEventListener('securitypolicyviolation', e => window.__csp.push(e.blockedURI + ' ' + e.violatedDirective));
const vrai = navigator.sendBeacon.bind(navigator);
Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: (u, b) => {
  if (String(u).includes('liens.')) { const l = JSON.parse(localStorage.getItem('__env') || '[]'); l.push(JSON.parse(b)); localStorage.setItem('__env', JSON.stringify(l)); window.__reel.push(vrai(u, b)); return true; }
  return vrai(u, b); } });
"""
ENV = "JSON.parse(localStorage.getItem('__env') || '[]')"
PAGE = "(document.querySelector('.page.is-active') || {}).id"
res = []
def note(m, nom, ok, **d): res.append(dict(moteur=m, essai=nom, ok=bool(ok), **d)); print(json.dumps(res[-1], ensure_ascii=False), flush=True)
def ouvrir(nav, url, **k):
    ctx = nav.new_context(**(k or dict(viewport={'width': 1440, 'height': 900}))); ctx.add_init_script(INIT); p = ctx.new_page(); p.err = []
    p.on('pageerror', lambda e: p.err.append(str(e)[:200])); p.goto(BASE + url, wait_until='load'); p.wait_for_timeout(1500); return ctx, p
def essai(m, nom, f):
    try: f()
    except Exception as e: note(m, nom, False, echec=str(e)[:300]); traceback.print_exc()
with sync_playwright() as pw:
    for m in sys.argv[2:]:
        nav = getattr(pw, m).launch()
        def lien():
            ctx, p = ouvrir(nav, f'/?c={CODE}'); u = p.url; p.wait_for_timeout(4500); e = p.evaluate(ENV)
            note(m, 'lien personnel accueil', 'c=' not in u and len(e) == 1 and e[0]['c'] == CODE and e[0]['s'] == 3 and e[0]['p'] == '/', url=u, envois=e, csp=p.evaluate('__csp'), parti=p.evaluate('__reel'), erreurs=p.err)
            p.evaluate("document.querySelector('.page.is-active [data-target=projects], [data-target=projects]').click()"); p.wait_for_timeout(2500); u1, a1 = p.url, p.evaluate(PAGE)
            p.go_back(); p.wait_for_timeout(2500); u2, a2 = p.url, p.evaluate(PAGE); p.go_forward(); p.wait_for_timeout(2500); u3, a3 = p.url, p.evaluate(PAGE)
            note(m, 'navigation et Retour après le lien', u1.endswith('#projets') and u3 == u1 and a1 == a3 != a2 and u2 == BASE + '/', etapes=[[u1, a1], [u2, a2], [u3, a3]], erreurs=p.err)
            n = len(p.evaluate(ENV)); p.goto(BASE + '/mentions-legales.html'); p.wait_for_timeout(500); e = p.evaluate(ENV)
            note(m, 'envoi en quittant la page', len(e) == n + 1 and e[-1]['p'] == '#projets' and e[-1]['s'] > 3, dernier=e[-1])
            p.goto(BASE + '/'); p.wait_for_timeout(4500); e2 = p.evaluate(ENV); note(m, 'retour sur le site, même code', len(e2) == len(e) + 1 and e2[-1]['c'] == CODE, dernier=e2[-1]); ctx.close()
        def ancre():
            ctx, p = ouvrir(nav, f'/?lang=en&c={CODE}#projet-paterr-suisse'); p.wait_for_timeout(3500)
            note(m, 'lien vers PATERR en anglais', p.url == BASE + '/?lang=en#projet-paterr-suisse' and p.evaluate(PAGE) == 'page-project-2' and p.evaluate('document.documentElement.lang') == 'en', url=p.url, page=p.evaluate(PAGE), envois=p.evaluate(ENV), erreurs=p.err); ctx.close()
        def ordinaire():
            ctx, p = ouvrir(nav, '/'); p.wait_for_timeout(4500); note(m, 'visiteur ordinaire : rien envoyé', p.evaluate(ENV) == [], erreurs=p.err); ctx.close()
        def film():
            ctx, p = ouvrir(nav, f'/?c={CODE}#projets'); p.evaluate("document.querySelector('[data-target=project-diploma]').click()"); p.wait_for_timeout(2500)
            p.locator('.page.is-active .film-preview').first.scroll_into_view_if_needed(); p.locator('.page.is-active .film-preview').first.click(); p.wait_for_timeout(1500)
            O = "document.querySelector('.film-player')?.classList.contains('is-open') || false"; a = p.evaluate(O); p.go_back(); p.wait_for_timeout(2500); b = p.evaluate(O)
            note(m, 'Retour ferme le film', a and not b and p.evaluate(PAGE) == 'page-projects', ouvert=a, apres=b, page=p.evaluate(PAGE), url=p.url, erreurs=p.err); ctx.close()
        def pied():
            for w in (360, 390):
                for lang in ('fr', 'en'):
                    k = dict(viewport={'width': w, 'height': 800}, device_scale_factor=2)
                    if m != 'firefox': k.update(is_mobile=True, has_touch=True)
                    for h in ('', '#projets'):
                        ctx, p = ouvrir(nav, f'/?lang={lang}{h}', **k); f = p.locator('.page.is-active .footer-bottom').first; f.scroll_into_view_if_needed(); p.wait_for_timeout(800)
                        d = f.evaluate("e => ({deborde: e.scrollWidth > e.clientWidth + 1, barres: [...e.querySelectorAll('.footer-sep')].filter(x => x.offsetParent).length, lignes: new Set([...e.children].filter(x => x.offsetParent).map(x => Math.round(x.getBoundingClientRect().bottom / 6))).size})")
                        if m == 'webkit': f.evaluate("e => { e.style.opacity = 1; }"); f.screenshot(path=f'{OUT}/pied_{w}_{lang}_{h[1:] or "accueil"}.png')
                        note(m, f'pied {w} {lang} {h}', not d['deborde'] and not d['barres'], **d, erreurs=p.err); ctx.close()
        for nom, f in (('lien', lien), ('ancre', ancre), ('ordinaire', ordinaire), ('film', film), ('pied', pied)): essai(m, nom, f)
        nav.close()
json.dump(res, open(f'{OUT}/visite_{sys.argv[2]}.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('ÉCHECS :', [(r['moteur'], r['essai']) for r in res if not r['ok']])
