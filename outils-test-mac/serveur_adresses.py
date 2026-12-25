# Serveur local comme GitHub Pages : /projets donne projets.html, sinon 404.html. python serveur_adresses.py <port> <dossier>
import os,re,io,sys,functools,http.server
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
    def end_headers(self): self.send_header('Cache-Control','no-store'); super().end_headers()
    def send_head(self): # demande par morceaux (films), comme GitHub Pages
        m=re.match(r'bytes=(\d+)-(\d*)$',self.headers.get('Range','')); p=self.translate_path(self.path)
        if not m or not os.path.isfile(p): return super().send_head()
        n=os.path.getsize(p); a=int(m[1]); b=min(int(m[2] or n-1),n-1)
        if a>=n: self.send_error(416); return None
        self.send_response(206); self.send_header('Content-Type',self.guess_type(p)); self.send_header('Accept-Ranges','bytes'); self.send_header('Content-Range',f'bytes {a}-{b}/{n}'); self.send_header('Content-Length',str(b-a+1)); self.end_headers()
        f=open(p,'rb'); f.seek(a); self.reste=b-a+1; return f
    def copyfile(self,src,out):
        n=getattr(self,'reste',None)
        if n is None: return super().copyfile(src,out)
        self.reste=None
        while n>0:
            d=src.read(min(65536,n))
            if not d: break
            out.write(d); n-=len(d)
    def translate_path(self,path):
        p=super().translate_path(path)
        if len(sys.argv)>3: # dossier prioritaire (ancienne version du code), le reste vient du dossier principal
            q=os.path.join(sys.argv[3],os.path.relpath(p,self.directory)); q=q+'.html' if os.path.exists(q+'.html') else os.path.join(q,'index.html') if os.path.isdir(q) and os.path.exists(os.path.join(q,'index.html')) else q
            if os.path.isfile(q): return q
        return p+'.html' if not os.path.exists(p) and os.path.exists(p+'.html') else p
class S(http.server.ThreadingHTTPServer):
    def handle_error(self,*a): pass
S(('127.0.0.1',int(sys.argv[1])),functools.partial(H,directory=sys.argv[2])).serve_forever()
