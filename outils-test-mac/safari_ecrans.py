# Vrai Safari, ancien (8001) et nouveau (8002) : vraie photo de l'ecran (screencapture) et vrais clics, sur ce que la capture de safaridriver ne montre pas.
import sys,time,json,subprocess
from selenium import webdriver
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.common.by import By
R=sys.argv[1]; J=lambda *a:print(json.dumps(a,ensure_ascii=False),flush=True)
d=webdriver.Safari(); d.set_window_size(1440,900); d.set_window_position(0,0); X=d.execute_script
def photo(n):
    r=subprocess.run(['screencapture','-x','-t','jpg',f'{R}/{n}.jpg'],capture_output=True,text=True)
    if r.returncode: J('screencapture',r.stderr[:200])
    d.save_screenshot(f'{R}/{n}_pilote.png')
def clic(sel):
    e=d.find_element(By.CSS_SELECTOR,sel); ActionChains(d).move_to_element(e).click().perform()
MEDIAS="return [].map.call(document.querySelectorAll('video'),function(v){return [v.className,Math.round(v.currentTime*10)/10,v.paused,v.readyState,v.networkState,v.videoWidth,v.error&&v.error.code]}).filter(function(v){return v[3]||v[4]!==0})"
def va(b,p): d.get(b+p); X("window.__e=[];addEventListener('error',function(e){__e.push(e.message)});addEventListener('unhandledrejection',function(e){__e.push(String(e.reason))})"); time.sleep(3)
def vis(v,b):
    va(b,'/projet-diplome?lang=fr'); X("document.querySelector('.section-stack-item').scrollIntoView({block:'center'})"); time.sleep(1); clic('.section-stack-item'); time.sleep(3)
    r=X("""var l=document.getElementById('lightbox'),s=l.querySelector('.lightbox-stage'),i=s.querySelector('img,canvas'),r=i.getBoundingClientRect(),c=getComputedStyle(i),q=null;
    if(i.tagName==='CANVAS'){try{q=[].slice.call(i.getContext('2d').getImageData(i.width/2,i.height/2,1,1).data)}catch(e){q=String(e)}}
    return [i.tagName,i.className,[i.naturalWidth||i.width,i.naturalHeight||i.height],[r.x,r.y,r.width,r.height].map(Math.round),c.opacity,c.visibility,getComputedStyle(s).opacity,getComputedStyle(l).opacity,q,s.innerHTML.slice(0,300)]"""); photo(v+'_visionneuse'); return r
def img(v,b):
    va(b,'/projet-paterr-suisse?lang=fr'); X("document.querySelector('.render-grid [data-full]').scrollIntoView({block:'center'})"); time.sleep(1.5); clic('.render-grid [data-full]'); time.sleep(3); photo(v+'_visionneuse_photo'); return X("var i=document.querySelector('.lightbox-stage img');return i&&[i.complete,i.naturalWidth,getComputedStyle(i).opacity,Math.round(i.getBoundingClientRect().width)]")
def maquette(v,b):
    va(b,'/projet-diplome?lang=fr'); X("document.querySelector('.site-model').scrollIntoView({block:'center'})"); time.sleep(6); photo(v+'_maquette'); return X("var c=document.querySelector('.site-model canvas');return [document.querySelector('.site-model').className,c&&[c.width,c.height,getComputedStyle(c).opacity],__e]")
def film(v,b):
    va(b,'/projet-paterr-suisse?lang=fr'); photo(v+'_apercu'); a=X(MEDIAS); clic('.page.is-active .film-preview'); time.sleep(4); photo(v+'_film'); return [a,X(MEDIAS),X("return [document.querySelector('.film-player').className,document.querySelector('.film-player-time').textContent,__e]")]
def etages(v,b):
    va(b,'/projet-paterr-suisse?lang=fr'); X("document.querySelector('.floor-frame').scrollIntoView({block:'center'})"); time.sleep(5); clic('.floor-stop:nth-of-type(3)'); time.sleep(3); photo(v+'_etages'); return X("var f=document.querySelector('.floor-frame');return [document.querySelector('.floor-dot').getAttribute('aria-valuenow'),f.className,f.innerHTML.slice(0,260),__e]")
def barre(v,b):
    va(b,'/?lang=fr'); photo(v+'_accueil'); r=X("var p=document.querySelector('.page.is-active');return p.offsetWidth-p.clientWidth"); X("document.getElementById('burger-btn').click()"); time.sleep(.8); photo(v+'_menu'); return r
for v,b in (('apres','http://127.0.0.1:8002'),('avant','http://127.0.0.1:8001')):
    for f in (barre,vis,img,maquette,film,etages):
        try: J(v,f.__name__,f(v,b))
        except Exception as e: J(v,f.__name__,'ECHEC',str(e)[:300])
print(subprocess.run(['sw_vers'],capture_output=True,text=True).stdout,d.capabilities.get('browserVersion')); d.quit()
