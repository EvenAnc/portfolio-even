# Vrai Safari : descente niveau par niveau de PATERR. Pret en combien de temps, noms, glisser regulier de 4 s, images dessinees par seconde, erreurs.
import sys, time, json
from selenium import webdriver
R = sys.argv[1]; B = 'http://127.0.0.1:8002'; J = lambda *a: print(json.dumps(a, ensure_ascii=False), flush=True)
d = webdriver.Safari(); d.set_window_size(1440, 900); d.set_script_timeout(40); X = d.execute_script
d.get(B + '/projet-paterr-suisse?lang=fr')
X("""window.__e=[];addEventListener('error',function(e){__e.push(e.message)});addEventListener('unhandledrejection',function(e){__e.push(String(e.reason))});
var o=CanvasRenderingContext2D.prototype.drawImage; window.__d=[]; CanvasRenderingContext2D.prototype.drawImage=function(){ if(this.canvas.className==='floor-canvas') __d.push(performance.now()); return o.apply(this,arguments); };
window.__f=[]; var n=performance.now(); requestAnimationFrame(function t(x){ __f.push(x-n); n=x; requestAnimationFrame(t); });""")
time.sleep(1.5)
for _ in range(2): X("document.querySelector('.floor-frame').scrollIntoView({block:'center'})"); time.sleep(.3)
d.save_screenshot(R + '/d_charge.png'); t = time.time()
while time.time() - t < 40 and not X("return document.querySelector('.floor-descent').classList.contains('is-ready')"): time.sleep(.1)
J('pret', round(time.time() - t, 1)); time.sleep(3)
BILAN = """var d=__d,f=__f,s=f.reduce(function(a,b){return a+b},0),g=0; for(var i=1;i<d.length;i++) g=Math.max(g,d[i]-d[i-1]);
return {dessins:d.length, parSeconde:d.length>1?Math.round(1000*d.length/(d[d.length-1]-d[0])):0, plusLongArret:Math.round(g), ecran:Math.round(1000*f.length/s), pire:Math.round(Math.max.apply(null,f)), image:document.querySelector('.floor-dot').getAttribute('aria-valuenow'), toile:document.querySelector('.floor-canvas').width}"""
for i in range(5):
    X("__d.length=0;__f.length=0;document.querySelectorAll('.floor-stop')[arguments[0]].click()", i); time.sleep(3.2); J('nom', i, X(BILAN)); d.save_screenshot(R + '/d_%d.png' % i)
X("document.querySelectorAll('.floor-stop')[0].click()"); time.sleep(3.5)
X("""var e=document.querySelector('.floor-slider'),b=e.getBoundingClientRect(),q=document.querySelector('.floor-dot').getBoundingClientRect(),x=q.left+q.width/2,y=q.top+q.height/2,l=b.height*.98;
function v(t,yy){e.dispatchEvent(new PointerEvent(t,{bubbles:true,cancelable:true,pointerId:7,isPrimary:true,button:0,buttons:1,pointerType:'mouse',clientX:x,clientY:yy}))}
__d.length=0;__f.length=0;v('pointerdown',y);var t0=performance.now();(function pas(){var k=Math.min(1,(performance.now()-t0)/4000);v('pointermove',y+l*k);if(k<1)requestAnimationFrame(pas);else v('pointerup',y+l)})()""")
time.sleep(4.4); J('glisser 4 s', X(BILAN)); time.sleep(1.5); d.save_screenshot(R + '/d_bas.png')
X("document.querySelector('.floor-descent').classList.add('vu');document.querySelector('.floor-close').hidden"); J('erreurs', X('return __e')); d.quit()
