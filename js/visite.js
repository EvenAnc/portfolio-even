// Visits through a personal link (?c=CODE) only; an ordinary visitor triggers nothing. Sends the code, the page and the seconds
// the page was visible, never an IP address nor a cookie. Explained in mentions-legales.html.
(() => {
    const TARGET = 'https://liens.even-anc.com/v', url = new URL(location.href);
    let code = url.searchParams.get('c');
    try {
        if (code) {
            sessionStorage.setItem('c', code);
            url.searchParams.delete('c');
            history.replaceState(history.state, '', url.pathname + url.search + url.hash);
        } else {
            code = sessionStorage.getItem('c');
        }
    } catch { /* storage refused: the code in the address still serves for this page */ }
    if (!/^[A-Z2-7]{10}$/.test(code || '')) return;

    const visit = Array.from(crypto.getRandomValues(new Uint8Array(12)), x => (x % 36).toString(36)).join('');
    let seconds = 0, sent = -1;
    const send = () => {
        if (seconds === sent || seconds < 3) return;
        sent = seconds;
        const body = JSON.stringify({ c: code, n: visit, s: seconds, p: (location.hash || location.pathname).slice(0, 40) });
        if (!navigator.sendBeacon?.(TARGET, body)) fetch(TARGET, { method: 'POST', body, keepalive: true }).catch(() => {});
    };
    setInterval(() => {
        if (document.visibilityState !== 'visible') return;
        seconds++;
        if (seconds === 3 || seconds % 15 === 0) send();
    }, 1000);
    addEventListener('pagehide', send);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') send(); });
})();
