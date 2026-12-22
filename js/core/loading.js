/**
 * When to do some work: once an element comes into view, once the browser
 * is idle, or not at all on a connection that should be spared.
 */

/**
 * Runs a callback once, the first time an element comes into view. Pages
 * scroll in their own box, and a rootMargin only counts from the box that
 * scrolls: the page of the element is the default root.
 * @param {Element} element
 * @param {() => void} callback
 * @param {IntersectionObserverInit} [options]
 */
export function onceVisible(element, callback, options) {
    const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        callback();
    }, { root: element.closest('.page'), ...options });
    observer.observe(element);
}

/**
 * Runs a job when the browser is idle.
 * @param {() => void} job
 * @param {number} timeout longest wait for idle time, in ms
 * @param {number} fallbackDelay delay in ms where idle time is unknown (Safari has no requestIdleCallback)
 */
export function whenIdle(job, timeout, fallbackDelay) {
    if ('requestIdleCallback' in window) requestIdleCallback(() => job(), { timeout });
    else setTimeout(job, fallbackDelay);
}

/**
 * @returns {boolean} true when the visitor asked the browser to save data
 */
export function savesData() {
    return Boolean(navigator.connection && navigator.connection.saveData);
}

/**
 * Background loading spends data the visitor did not ask for: skipped when
 * they asked to save data or when the connection is slow.
 * @returns {boolean}
 */
export function isConnectionConstrained() {
    const connection = navigator.connection;
    return savesData() || Boolean(connection && /(^|-)2g$/.test(connection.effectiveType || ''));
}
