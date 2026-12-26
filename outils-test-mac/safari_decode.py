# Vrai Safari : quelle facon de preparer une image marche (pixels non vides) et combien de temps bloque-t-elle la page ?
import json, time
from selenium import webdriver
d = webdriver.Safari(); d.set_window_size(1200, 800); d.set_script_timeout(30); d.get('http://127.0.0.1:8002/outils-test-mac/decode.html')
t = time.time()
while time.time() - t < 60 and not d.execute_script('return !!window.fini'): time.sleep(.5)
o = d.execute_script('return out'); [print(k, json.dumps(v)) for k, v in o.items()]; d.quit()
