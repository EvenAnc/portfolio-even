# Vrai Safari : adresses et taille des images de la visionneuse.
import sys,time,json
from selenium import webdriver
d=webdriver.Safari(); B=sys.argv[1]
for w,h in ((1440,900),(700,900)):
    d.set_window_size(w,h)
    for s,sel in (('projets',None),('projet-paterr-suisse','#page-project-2 [data-gallery-group] [data-full]'),('dessins','#page-drawings .drawing-item .frame-wrap'),('projet-diplome','#page-project-diploma [data-section-gallery] .section-stack-item')):
        d.get(f'{B}/{s}?lang=fr'); time.sleep(2)
        r=d.execute_script("return {u:location.pathname,t:document.title,p:(document.querySelector('.page.is-active')||{}).id,n:document.querySelectorAll('.page').length}")
        if sel:
            d.execute_script("document.querySelector(arguments[0]).click()",sel); time.sleep(4)
            r['v']=d.execute_script("""var l=document.getElementById('lightbox'),i=l.querySelector('.lightbox-stage img,.lightbox-stage canvas');if(!i)return null;var r=i.getBoundingClientRect(),n=[i.naturalWidth||i.width,i.naturalHeight||i.height];
            return {ecran:[innerWidth,innerHeight],img:[Math.round(r.width),Math.round(r.height)],part:Math.round(100*r.width/Math.min(innerWidth,innerHeight*n[0]/n[1])),recouvre:[].filter.call(l.querySelectorAll('.lightbox-tool,.lightbox-close,.lightbox-arrow,.lightbox-dots'),function(e){var b=e.getBoundingClientRect();return b.width&&r.left<b.right&&r.right>b.left&&r.top<b.bottom&&r.bottom>b.top}).length}""")
            d.execute_script("document.querySelector('.lightbox-arrow--next').click()"); time.sleep(2)
            r['suivant']=d.execute_script("return [].findIndex.call(document.querySelectorAll('.lightbox-dot'),function(x){return x.classList.contains('is-active')})")
            d.execute_script("document.querySelector('.lightbox-close').click()")
        print(json.dumps(r,ensure_ascii=False),flush=True)
d.quit()
