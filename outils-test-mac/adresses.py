# Adresses par page, navigation, suivi des visites, commandes de la visionneuse : python adresses.py <url> <moteur>
import sys,json,re,urllib.request
from playwright.sync_api import sync_playwright
BASE,M=sys.argv[1:3]; ko=[]
S={'':'page-home','projets':'page-projects','projet-diplome':'page-project-diploma','projet-paterr-suisse':'page-project-2','synthese-etudes':'page-project-3','projet-a-suivre':'page-project-4','dessins':'page-drawings','diplome':'page-diploma','hobbies':'page-hobbies'}
def dit(nom,ok,d=''):
    print('ok ' if ok else 'KO ',M,nom,d if not ok else '',flush=True)
    if not ok: ko.append(nom)
INIT="""window.__env=[];Object.defineProperty(navigator,'sendBeacon',{configurable:true,value:(u,b)=>{if(String(u).includes('liens.'))window.__env.push(JSON.parse(b));return true}})"""
P="(document.querySelector('.page.is-active')||{}).id"
with sync_playwright() as pw:
    nav=getattr(pw,M).launch()
    def ctx(**k):
        c=nav.new_context(**(k or dict(viewport={'width':1440,'height':900}))); c.add_init_script(INIT); p=c.new_page(); p.err=[]
        p.on('pageerror',lambda e:p.err.append(str(e)[:200])); p.on('response',lambda r:p.err.append(f'{r.status} {r.url}') if r.status>=400 and r.url.startswith(BASE) else None)
        p.route('**/*',lambda r:r.continue_() if r.request.url.startswith((BASE,'data:','blob:')) else r.abort()); return c,p
    def aller(p,u,ms=900): p.goto('about:blank'); p.goto(BASE+u,wait_until='load'); p.wait_for_timeout(ms)
    c,p=ctx(); n=None
    for s,i in S.items():
        aller(p,f'/{s}?lang=fr'); d=p.evaluate("()=>({u:location.href,t:document.title,c:document.querySelector('link[rel=canonical]').href,n:document.querySelectorAll('.page').length,e:document.querySelectorAll('*').length,g:document.querySelectorAll('template').length,op:[...document.querySelectorAll('.page')].map(x=>x.id).join()})"); a=p.evaluate(P)
        if n is None: n=d
        dit('adresse /'+s,a==i and d['u'].rstrip('/')==f'{BASE}/{s}'.rstrip('/') and d['c']=='https://even-anc.com/'+s and d['n']==9 and d['g']==0 and d['op']==n['op'] and abs(d['e']-n['e'])<80 and not p.err,(a,d,p.err,n['e']))
    for u,f in (('/?lang=fr#dessins','/dessins'),('/?lang=en#projet-paterr-suisse','/projet-paterr-suisse?lang=en'),('/?lang=fr#projet-03','/synthese-etudes'),('/?lang=fr#nimporte','/'),('/?lang=fr#contact','/')):
        aller(p,u); dit('ancienne '+u,p.url==BASE+f,p.url)
    dit('contact visible',p.wait_for_timeout(1800) or p.evaluate("()=>{const r=document.getElementById('home-contact').getBoundingClientRect();return r.top<innerHeight}"))
    aller(p,'/?lang=fr'); p.click('#burger-btn'); p.wait_for_timeout(900); p.click('.menu-nav-item[data-target=drawings]'); p.wait_for_timeout(2200); a=(p.url,p.evaluate(P)); p.reload(); p.wait_for_timeout(900); b=(p.url,p.evaluate(P)); p.go_back(); p.wait_for_timeout(1500); z=(p.url,p.evaluate(P)); p.go_forward(); p.wait_for_timeout(1500); y=(p.url,p.evaluate(P))
    dit('menu, recharger, retour, avance',a==b==y==(BASE+'/dessins','page-drawings') and z==(BASE+'/','page-home'),(a,b,z,y))
    p.click('.lang-btn[data-lang=en]'); p.wait_for_timeout(800); dit('langue',p.url==BASE+'/dessins?lang=en' and p.evaluate("document.querySelector('link[rel=canonical]').href").endswith('/dessins?lang=en') and p.title().startswith('Drawings'),(p.url,p.title())); dit('erreurs',not p.err,p.err); c.close()
    for u,cle in (('/?lang=fr&c=ABCDEFGH23#projet-paterr-suisse','projet-paterr-suisse'),('/projet-paterr-suisse?lang=fr&c=ABCDEFGH23','projet-paterr-suisse'),('/?lang=fr&c=ABCDEFGH23','accueil')):
        c,p=ctx(); aller(p,u,4600); e=p.evaluate('window.__env'); k=list(e[0]['p']) if e else []; dit('suivi '+u,len(e)>=1 and e[0]['c']=='ABCDEFGH23' and all(x.split('/')[0]==cle for x in k) and 'c=ABCDEFGH23' in p.url,(e,p.url)); c.close()
    c,p=ctx(); aller(p,'/projet-diplome?lang=fr',4200); dit('visiteur ordinaire',p.evaluate('window.__env')==[]); c.close()
    # visionneuse
    c,p=ctx(); aller(p,'/dessins?lang=fr'); I="()=>{const i=document.querySelector('.lightbox-stage img');const r=i&&i.getBoundingClientRect();return {ouvert:document.getElementById('lightbox').getAttribute('aria-hidden')==='false',src:i&&i.src.split('/').pop(),w:r&&Math.round(r.width),h:r&&Math.round(r.height),x:r&&Math.round(r.x),n:[...document.querySelectorAll('.lightbox-dot')].findIndex(d=>d.classList.contains('is-active')),z:document.getElementById('lightbox').classList.contains('is-zoomed')}}"
    et=lambda ms=700:(p.wait_for_timeout(ms),p.evaluate(I))[1]
    p.locator('#page-drawings .drawing-item .frame-wrap').first.click(); a=et(1500); p.mouse.move(700,400); p.click('.lightbox-arrow--next'); b=et(); p.click('.lightbox-arrow--prev'); d=et(); p.keyboard.press('ArrowRight'); e=et(); p.locator('.lightbox-dot').nth(5).click(); f=et()
    dit('fleches, clavier, points',a['ouvert'] and (a['n'],b['n'],d['n'],e['n'],f['n'])==(0,1,0,1,5) and len({a['src'],b['src'],f['src']})==3,(a,b,d,e,f))
    p.click('.lightbox-zoom-toggle'); g=et(); s=p.evaluate("()=>{const r=document.querySelector('.lightbox-zoom').getBoundingClientRect();return r.width>0&&r.right<=innerWidth}"); p.mouse.move(700,450); p.mouse.down(); p.mouse.move(700,250,steps=4); p.mouse.up(); g2=p.evaluate("document.querySelector('.lightbox-stage img').style.transform"); p.evaluate("()=>{const r=document.querySelector('.lightbox-zoom-range');r.value=3;r.dispatchEvent(new Event('input'))}"); g3=et(); p.click('.lightbox-zoom-toggle'); h=et()
    dit('zoom, glisser, curseur',g['z'] and s and abs(g['w']-2*f['w'])<4 and '0px, 0px' not in g2 and abs(g3['w']-3*f['w'])<6 and not h['z'] and h['w']==f['w'],(f,g,s,g2,g3,h))
    p.mouse.move(720,450); p.mouse.wheel(0,-300); w=et(); dit('molette',w['z'] and w['w']>f['w'],w); p.click('.lightbox-zoom-toggle')
    p.set_viewport_size({'width':900,'height':1200}); r=et(); p.set_viewport_size({'width':1440,'height':900}); r2=et(); dit('fenetre changee',r['w']>r2['w'] and r2['w']==h['w'],(r,r2))
    p.wait_for_timeout(2600); cache=p.evaluate("getComputedStyle(document.querySelector('.lightbox-tools')).opacity"); p.mouse.move(600,300); p.wait_for_timeout(700); vu=p.evaluate("getComputedStyle(document.querySelector('.lightbox-tools')).opacity"); dit('boutons se cachent et reviennent',float(cache)<.1 and float(vu)>.9,(cache,vu))
    p.click('.lightbox-fullscreen') if p.evaluate("getComputedStyle(document.querySelector('.lightbox-fullscreen')).display")!='none' else None; r=et(1200); dit('plein ecran sans casse',r['ouvert'] and r['w']>100,r)
    p.evaluate("document.fullscreenElement&&document.exitFullscreen()"); p.wait_for_timeout(700)
    p.mouse.move(5,5); p.click('.lightbox-close'); r=et(); dit('fermer',not r['ouvert'],r)
    p.locator('#page-drawings .drawing-item .frame-wrap').first.click(); et(1200); p.mouse.click(60,200); dit('clic a cote ferme',not et()['ouvert'])
    p.locator('#page-drawings .drawing-item .frame-wrap').first.click(); et(1200); p.keyboard.press('Escape'); dit('echap ferme',not et()['ouvert']); dit('logo et chiffres retires',p.evaluate("!document.querySelector('.lightbox-logo,.lightbox-counter')")); dit('erreurs visionneuse',not p.err,p.err); c.close()
    if M!='firefox':
        c,p=ctx(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=2); aller(p,'/dessins?lang=fr'); p.locator('#page-drawings .drawing-item .frame-wrap').first.tap(); et(1800)
        for _ in range(20): p.locator('.lightbox-arrow--next').tap(); p.wait_for_timeout(120)
        a=et(900); v=p.evaluate("()=>{const w=document.querySelector('.lightbox-dots').getBoundingClientRect(),d=document.querySelector('.lightbox-dot.is-active').getBoundingClientRect();return d.left>=w.left-1&&d.right<=w.right+1&&w.left>=0&&w.right<=innerWidth}"); dit('39 points sur telephone',a['n']==20 and v,(a,v)); p.set_viewport_size({'width':844,'height':390}); b=et(900); dit('telephone tourne',b['h']>=388 or b['w']>=700,b); p.locator('.lightbox-close').tap(); dit('fermer tel',not et()['ouvert']); dit('erreurs tel',not p.err,p.err); c.close()
    nav.close()
print('ECHECS',M,ko)
