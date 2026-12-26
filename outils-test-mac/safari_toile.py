import json, time, sys
from selenium import webdriver
R = sys.argv[1]
LIRE = """var c=document.querySelector('.floor-canvas'),t=document.createElement('canvas');t.width=t.height=4;var k=t.getContext('2d',{willReadFrequently:true});k.drawImage(c,0,0,4,4);var d=k.getImageData(0,0,4,4).data,s=0;for(var i=3;i<64;i+=4)s+=d[i];return [c.width,c.height,'opaque '+s/16,'couleur '+d[0]+' '+d[21],getComputedStyle(c).opacity]"""
def neuf():
    d = webdriver.Safari(); d.set_window_size(1440, 900); d.set_script_timeout(30); return d
for ordre in ('normal', 'inverse'):
    d = neuf(); d.get('http://127.0.0.1:8002/outils-test-mac/toile.html?ordre=' + ordre); t = time.time()
    while time.time() - t < 40 and not d.execute_script('return !!window.fini'): time.sleep(.5)
    time.sleep(1); d.save_screenshot(R + '/t_%s.png' % ordre); print(ordre); [print('  ', json.dumps(l)) for l in d.execute_script('return out')]; d.quit()
for nom, port in (('ancien', 8001), ('nouveau', 8002)):
    d = neuf(); d.get('http://127.0.0.1:%d/projet-paterr-suisse?lang=fr' % port); time.sleep(2)
    for _ in range(2): d.execute_script("document.querySelector('.floor-frame').scrollIntoView({block:'center'})"); time.sleep(2)
    d.execute_script("document.querySelectorAll('.floor-stop')[2].click()"); time.sleep(4); d.save_screenshot(R + '/t_%s.png' % nom)
    try: print(nom, json.dumps(d.execute_script(LIRE)))
    except Exception as e: print(nom, 'ERR', str(e)[:200])
    if port == 8002:
        for i, code in enumerate(("document.querySelector('.floor-canvas').style.cssText='transition:none;opacity:1'",
            "var c=document.querySelector('.floor-canvas');c.width=c.width+1",
            "var c=document.querySelector('.floor-canvas'),n=c.cloneNode();n.width=1037;n.height=648;c.after(n);var i=new Image();i.src='/assets/opt/paterr-etages-v3/f162.webp';i.decode().then(function(){n.getContext('2d').drawImage(i,0,0,1037,648)});window.__n=n",
            "__n.remove();var c=document.querySelector('.floor-canvas'),n=c.cloneNode();n.width=1037;n.height=648;c.after(n);var i=new Image();i.src='/assets/opt/paterr-etages-v3/f162.webp';i.decode().then(function(){n.getContext('2d',{willReadFrequently:true}).drawImage(i,0,0,1037,648)})")):
            d.execute_script(code); time.sleep(1.5); d.save_screenshot(R + '/t_n%d.png' % i)
    d.quit()
