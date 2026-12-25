# Serveur local comme GitHub Pages : /projets donne projets.html, sinon 404.html. python serveur_adresses.py <port> <dossier>
import os,sys,functools,http.server
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
    def end_headers(self): self.send_header('Cache-Control','no-store'); super().end_headers()
    def translate_path(self,path):
        p=super().translate_path(path)
        return p+'.html' if not os.path.exists(p) and os.path.exists(p+'.html') else p
class S(http.server.ThreadingHTTPServer):
    def handle_error(self,*a): pass
S(('127.0.0.1',int(sys.argv[1])),functools.partial(H,directory=sys.argv[2])).serve_forever()
