import json, time
from selenium import webdriver
for essai in (1, 2):
    d = webdriver.Safari(); d.set_window_size(1440, 900); d.set_script_timeout(30); X = d.execute_script
    d.get('http://127.0.0.1:8002/outils-test-mac/decode3.html'); t = time.time()
    while time.time() - t < 80 and not X('return !!window.fini'): time.sleep(.5)
    print('ESSAI', essai); [print('  ', k, json.dumps(v)) for k, v in X('return out').items()]
    d.get('http://127.0.0.1:8002/projet-paterr-suisse?lang=fr')
    X("""window.__w=[];window.__b=[];window.__e=[];addEventListener('error',function(e){__e.push(e.message)});addEventListener('unhandledrejection',function(e){__e.push(String(e.reason))});
var W=window.Worker,T=performance.now();window.Worker=function(u){var w=new W(u);__w.push(['cree',Math.round(performance.now()-T),String(u)]);w.addEventListener('message',function(e){__w.push([e.data.isReady?'pret':(e.data.image?'img '+e.data.image.width:'vide'),Math.round(performance.now()-T)])});w.addEventListener('error',function(e){__w.push(['erreur '+e.message,0])});return w};
var B=window.createImageBitmap;window.createImageBitmap=function(f){return B.call(window,f).then(function(i){__b.push('ok '+i.width);return i},function(e){__b.push('ERR '+e.name+' '+e.message+' '+f.type+' '+f.size);throw e})};
var o=CanvasRenderingContext2D.prototype.drawImage;window.__d=0;CanvasRenderingContext2D.prototype.drawImage=function(){if(this.canvas.className==='floor-canvas')__d++;return o.apply(this,arguments)}""")
    time.sleep(1); X("document.querySelector('.floor-frame').scrollIntoView({block:'center'})"); time.sleep(4)
    for i in (2, 4): X("document.querySelectorAll('.floor-stop')[arguments[0]].click()", i); time.sleep(3)
    r = X("return {w:__w.slice(0,12),nw:__w.length,b:__b.slice(0,8),nb:__b.length,d:__d,e:__e,cls:document.querySelector('.floor-descent').className,ctl:!!navigator.serviceWorker.controller,fen:[innerWidth,innerHeight],toile:[document.querySelector('.floor-canvas').width,document.querySelector('.floor-canvas').height],img:performance.getEntriesByType('resource').filter(function(e){return /etages-v3/.test(e.name)}).length}")
    [print('  site', k, json.dumps(v)) for k, v in r.items()]; d.quit()
