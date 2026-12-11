# Test Mac : sert une version du site et glisse /__test.js en tête de index.html (hasard fixe, erreurs relevées).
import http.server, os, sys, functools
PORT, RACINE = int(sys.argv[1]), os.path.abspath(sys.argv[2]); ICI = os.path.dirname(os.path.abspath(__file__))
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        p = self.path.split('?')[0].split('#')[0]
        if p == '/__test.js':
            body = open(os.path.join(ICI, '__test.js'), 'rb').read(); ct = 'text/javascript'
        elif p in ('/', '/index.html'):
            body = open(os.path.join(RACINE, 'index.html'), 'rb').read().replace(b'<head>', b'<head><script src="/__test.js"></script>', 1); ct = 'text/html; charset=utf-8'
        else: return super().do_GET()
        self.send_response(200); self.send_header('Content-Type', ct); self.send_header('Content-Length', str(len(body))); self.send_header('Cache-Control', 'no-store'); self.end_headers(); self.wfile.write(body)
http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(H, directory=RACINE)).serve_forever()
