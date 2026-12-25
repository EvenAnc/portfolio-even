# Vrai Safari : avant (8001) / apres (8002). Fluidite au defilement, images en retard, puis parcours du visiteur sur la nouvelle version.
import sys,time,json
from selenium import webdriver
R=sys.argv[1]; d=webdriver.Safari(); d.set_window_size(1440,900); d.set_script_timeout(40); J=lambda *a:print(json.dumps(a,ensure_ascii=False),flush=True)
DEFILE="""var fin=arguments[arguments.length-1],p=document.querySelector('.page.is-active'),D=[],L=performance.now(),t0=L,tw=0,vides={};
function f(t){D.push(t-L);L=t;p.scrollTop+=14;if(t-tw>120){tw=t;p.querySelectorAll('img').forEach(function(i){var r=i.getBoundingClientRect();if(r.width>20&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth&&!(i.complete&&i.naturalWidth)&&!i.closest('.carousel-slide:not(.is-active)'))vides[i.src.split('/').pop()]=1})}
if(t-t0<6500&&p.scrollTop+p.clientHeight<p.scrollHeight-4)requestAnimationFrame(f);else{D=D.slice(3);var s=D.reduce(function(a,b){return a+b},0);fin({ips:Math.round(1000*D.length/s),lentes25:D.filter(function(x){return x>25}).length,pire:Math.round(Math.max.apply(null,D)),images:D.length,vides:Object.keys(vides).slice(0,6)})}}requestAnimationFrame(f);"""
for s in ('','projets','projet-diplome','projet-paterr-suisse','synthese-etudes','dessins'):
    for v,b in (('avant','http://127.0.0.1:8001'),('apres','http://127.0.0.1:8002')):
        try:
            d.get(f'{b}/{s}?lang=fr'); time.sleep(2.2); r=d.execute_async_script(DEFILE)
            r['fcp']=d.execute_script("var e=performance.getEntriesByName('first-contentful-paint')[0];return e?Math.round(e.startTime):null"); J(v,s or 'accueil',r)
        except Exception as e: J(v,s,'ECHEC',str(e)[:200])
B='http://127.0.0.1:8002'; X=d.execute_script
def essai(n,f):
    try: J(n,f())
    except Exception as e: J(n,'ECHEC',str(e)[:250])
ERR="window.__e=[];addEventListener('error',function(e){__e.push(e.message)});addEventListener('unhandledrejection',function(e){__e.push(String(e.reason))})"
def va(p): d.get(B+p); X(ERR); time.sleep(1.5)
def menu():
    va('/?lang=fr'); d.save_screenshot(R+'/s_accueil.png'); X("document.getElementById('burger-btn').click()"); time.sleep(.6); d.save_screenshot(R+'/s_menu.png'); X("document.querySelector('.menu-nav-item[data-target=drawings]').click()"); time.sleep(.9); return X("return [document.querySelector('.page.is-active').id,location.pathname,document.body.classList.contains('is-menu-open'),__e]")
def carnet():
    va('/?lang=fr'); X("var p=document.querySelector('.page.is-active');p.scrollTop=document.querySelector('#notebook-section').offsetTop-80"); time.sleep(2.5); d.save_screenshot(R+'/s_carnet.png'); return X("return [document.querySelector('.notebook-sheet').classList.contains('is-prerendered'),document.querySelectorAll('.projects-preview img').length,__e]")
def carrousel():
    va('/dessins?lang=fr'); X("document.querySelector('.page.is-active .carousel').scrollIntoView({block:'center'})"); time.sleep(1); a="return [].findIndex.call(document.querySelectorAll('.page.is-active .carousel-slide'),function(x){return x.classList.contains('is-active')})"; i=X(a); X("document.querySelector('.page.is-active .carousel-arrow--next').click()"); time.sleep(.7); d.save_screenshot(R+'/s_carrousel.png'); return [i,X(a),X("return [].map.call(document.querySelector('.page.is-active .carousel-toggle').children,function(e){return getComputedStyle(e).opacity})"),X('return __e')]
def vis():
    va('/projet-diplome?lang=fr'); X("document.querySelector('.section-stack-item').click()"); time.sleep(14); r=X("var i=document.querySelector('.lightbox-stage img,.lightbox-stage canvas');return [document.getElementById('lightbox').getAttribute('aria-hidden'),i&&Math.round(i.getBoundingClientRect().width)]"); d.save_screenshot(R+'/s_visionneuse.png'); X("document.querySelector('.lightbox-close').click()"); time.sleep(.6); return [r,X("return [document.getElementById('lightbox').getAttribute('aria-hidden'),__e]")]
def maquette():
    va('/projet-diplome?lang=fr'); X("document.querySelector('.site-model').scrollIntoView({block:'center'})"); time.sleep(.3); d.save_screenshot(R+'/s_maquette_charge.png'); t=time.time()
    while time.time()-t<30 and not X("return document.querySelector('.site-model').classList.contains('is-ready')"): time.sleep(.3)
    q=round(time.time()-t,1); time.sleep(1); d.save_screenshot(R+'/s_maquette.png'); return [q,X("return [document.querySelector('.site-model').className,__e]")]
def film():
    va('/projet-paterr-suisse?lang=fr'); time.sleep(2); d.save_screenshot(R+'/s_paterr.png'); n=X("return [].map.call(document.querySelectorAll('.page.is-active .film-preview-video'),function(v){return [v.className,Math.round(v.currentTime*10)/10,v.paused]})"); X("document.querySelector('.page.is-active .film-preview').click()"); time.sleep(3); d.save_screenshot(R+'/s_film.png'); r=X("var v=document.querySelector('.film-player-video');return [document.querySelector('.film-player').className,v&&Math.round(v.currentTime*10)/10,document.querySelector('.film-player-time').textContent]"); return [n,r,X('return __e')]
def etages():
    va('/projet-paterr-suisse?lang=fr'); X("document.querySelector('.floor-frame').scrollIntoView({block:'center'})"); time.sleep(3); X("document.querySelectorAll('.floor-stop')[2].click()"); time.sleep(1.8); d.save_screenshot(R+'/s_etages.png'); return X("return [document.querySelector('.floor-dot').getAttribute('aria-valuenow'),__e]")
def langue():
    va('/dessins?lang=en'); return X("return [document.title,location.search,document.documentElement.lang,document.documentElement.className,__e]")
def ancienne():
    va('/#dessins'); return X("return [document.querySelector('.page.is-active').id,location.pathname]")
for n,f in (('menu',menu),('carnet',carnet),('carrousel',carrousel),('visionneuse',vis),('maquette',maquette),('film',film),('etages',etages),('anglais',langue),('ancienne adresse',ancienne)): essai(n,f)
d.quit()
