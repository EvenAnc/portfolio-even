# Mesure de la visionneuse (tailles d'image, boutons recouverts) : python visionneuse.py <url> <dossier> <moteur>
import sys,os,json
from playwright.sync_api import sync_playwright
BASE,OUT,M=sys.argv[1:4]; os.makedirs(OUT,exist_ok=True)
EC={'ordi':(1900,910,0),'portable':(1366,650,0),'tablette':(820,1180,1),'tablette_couchee':(1180,820,1),'tel':(390,844,1),'tel_petit':(320,568,1),'tel_couche':(844,390,1),'tel_petit_couche':(667,375,1)}
CAS=[('photo','projet-paterr-suisse','#page-project-2 [data-gallery-group] [data-full]'),('plan','projet-paterr-suisse','#page-project-2 .carousel .drawing-sheet-wrap'),('dessin','dessins','#page-drawings .drawing-item .frame-wrap'),('pdf','projet-diplome','#page-project-diploma [data-section-gallery] .section-stack-item')]
JS="""()=>{const l=document.getElementById('lightbox'),i=l.querySelector('.lightbox-stage img,.lightbox-stage canvas');if(!i)return null;const r=i.getBoundingClientRect();
const nat=[i.naturalWidth||i.width,i.naturalHeight||i.height];const c=[...l.querySelectorAll('.lightbox-tool,.lightbox-close,.lightbox-arrow,.lightbox-dots')].filter(e=>e.getBoundingClientRect().width);
const rec=c.filter(e=>{const b=e.getBoundingClientRect();return r.left<b.right&&r.right>b.left&&r.top<b.bottom&&r.bottom>b.top}).map(e=>e.className);
const hors=c.filter(e=>{const b=e.getBoundingClientRect();return b.left<0||b.top<0||b.right>innerWidth||b.bottom>innerHeight}).map(e=>e.className);
return {img:[Math.round(r.width),Math.round(r.height)],nat,pct:Math.round(100*r.width*r.height/innerWidth/innerHeight),ideal:Math.round(100*Math.min(innerWidth/nat[0],innerHeight/nat[1])**2*nat[0]*nat[1]/innerWidth/innerHeight),recouvre:rec,hors,points:document.querySelectorAll('.lightbox-dot').length}}"""
with sync_playwright() as pw:
    nav=getattr(pw,M).launch(args=['--mute-audio'] if M=='chromium' else [])
    for e,(w,h,t) in EC.items():
        if len(sys.argv)>4 and e not in sys.argv[4].split(','): continue
        k=dict(viewport={'width':w,'height':h},has_touch=bool(t)); 
        if t and M!='firefox': k['is_mobile']=True
        ctx=nav.new_context(**k); p=ctx.new_page(); err=[]; p.on('pageerror',lambda x:err.append(str(x)[:150]))
        p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(BASE) or r.request.url.startswith(('data:','blob:')) else r.abort())
        for nom,ancre,sel in CAS:
            p.goto('about:blank'); p.goto(f'{BASE}/?lang=fr#{ancre}',wait_until='load'); p.wait_for_timeout(900)
            p.evaluate("s=>{const e=[...document.querySelectorAll(s)].find(x=>!x.closest('.carousel-slide')||x.closest('.carousel-slide.is-active'));e.click()}",sel); p.wait_for_timeout(600)
            try: p.wait_for_function("()=>document.querySelector('.lightbox-stage img,.lightbox-stage canvas')&&!document.querySelector('.lightbox-loader.is-active')",timeout=9000)
            except Exception: pass
            p.wait_for_timeout(600); r=p.evaluate(JS); print(e,nom,json.dumps(r,ensure_ascii=False),err,flush=True)
            p.screenshot(path=f'{OUT}/{M}_{e}_{nom}.jpg',type='jpeg',quality=70)
        ctx.close()
    nav.close()
