# Temoin : une toile toute simple s'affiche-t-elle sur ce Mac ? Puis la barre de defilement et le menu de la nouvelle version.
import sys,time,json,subprocess
from selenium import webdriver
R=sys.argv[1]; J=lambda *a:print(json.dumps(a,ensure_ascii=False),flush=True)
d=webdriver.Safari(); d.set_window_size(1440,900); X=d.execute_script
d.get('http://127.0.0.1:8002/404.html'); time.sleep(1)
r=X("""var S=[],B=document.body;B.innerHTML='';B.style.cssText='background:#fff;margin:0;display:block';
[[200,200,'2d'],[1600,1000,'2d'],[3571,2399,'2d'],[300,200,'webgl'],[300,200,'webgl2']].forEach(function(t){var c=document.createElement('canvas');c.width=t[0];c.height=t[1];c.style.cssText='width:260px;height:180px;margin:6px;border:2px solid blue';B.appendChild(c);
try{var g=c.getContext(t[2],{preserveDrawingBuffer:true});if(!g){S.push([t,'pas de contexte']);return}
if(t[2]==='2d'){g.fillStyle='#f00';g.fillRect(0,0,t[0],t[1]);S.push([t,[].slice.call(g.getImageData(5,5,1,1).data)])}
else{g.clearColor(0,1,0,1);g.clear(g.COLOR_BUFFER_BIT);var q=new Uint8Array(4);g.readPixels(5,5,1,1,g.RGBA,g.UNSIGNED_BYTE,q);var i=g.getExtension('WEBGL_debug_renderer_info');S.push([t,[].slice.call(q),i&&g.getParameter(i.UNMASKED_RENDERER_WEBGL)])}}catch(e){S.push([t,String(e)])}});return S""")
for x in r: J('toile',x)
time.sleep(2); subprocess.run(['screencapture','-x','-t','jpg',f'{R}/temoin.jpg']); d.save_screenshot(f'{R}/temoin_pilote.png')
for v,b in (('avant','http://127.0.0.1:8001'),('apres','http://127.0.0.1:8002')):
    d.get(b+'/?lang=fr'); time.sleep(2.5); d.save_screenshot(f'{R}/{v}_accueil.png'); w=X("var p=document.querySelector('.page.is-active');return p.offsetWidth-p.clientWidth"); X("document.getElementById('burger-btn').click()"); time.sleep(.8); d.save_screenshot(f'{R}/{v}_menu.png'); J(v,'largeur de la barre',w)
d.quit()
