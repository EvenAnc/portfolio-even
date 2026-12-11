(function () {
  var s = 12345;
  Math.random = function () { s |= 0; s = s + 0x6D2B79F5 | 0; var t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  // Test seulement : garde l'image WebGL lisible après affichage, pour vérifier que la 3D est bien dessinée.
  var gc = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, opts) { if (/webgl/.test(type)) { opts = Object.assign({}, opts || {}, { preserveDrawingBuffer: true }); } return gc.call(this, type, opts); };
  // Test seulement : compte les images où la 3D a réellement dessiné (appels de dessin WebGL).
  window.__dessins = 0; window.__drew = false;
  [window.WebGLRenderingContext, window.WebGL2RenderingContext].forEach(function (C) { if (!C) return;
    ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'].forEach(function (m) { var o = C.prototype[m]; if (!o) return;
      C.prototype[m] = function () { window.__drew = true; return o.apply(this, arguments); }; }); });
  (function boucle() { if (window.__drew) { window.__dessins++; window.__drew = false; } requestAnimationFrame(boucle); })();
  window.__errs = [];
  addEventListener('error', function (e) { __errs.push('erreur: ' + (e.message || (e.target && (e.target.currentSrc || e.target.src || e.target.href)) || '?')); }, true);
  addEventListener('unhandledrejection', function (e) { __errs.push('promesse: ' + String(e.reason && e.reason.message || e.reason).slice(0, 150)); });
  var ce = console.error; console.error = function () { __errs.push('console: ' + [].slice.call(arguments).map(function (x) { return x && x.stack ? x + ' | pile: ' + String(x.stack).slice(0, 600) : String(x); }).join(' ').slice(0, 900)); return ce.apply(console, arguments); };
  window.__p = { lcp: null, cls: 0 };
  try { new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { __p.lcp = e.startTime; }); }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch (e) {}
  try { new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { if (!e.hadRecentInput) __p.cls += e.value; }); }).observe({ type: 'layout-shift', buffered: true }); } catch (e) {}
})();
