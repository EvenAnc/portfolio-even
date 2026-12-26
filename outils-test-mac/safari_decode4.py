import json, time, sys
from selenium import webdriver
R = sys.argv[1]
d = webdriver.Safari(); d.set_window_size(1440, 900); d.set_script_timeout(30); X = d.execute_script
d.get('http://127.0.0.1:8002/outils-test-mac/decode4.html'); t = time.time()
while time.time() - t < 80 and not X('return !!window.fini'): time.sleep(.5)
[print('  ', k, json.dumps(v)) for k, v in X('return out').items()]
d.quit()
