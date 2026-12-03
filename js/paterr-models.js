/**
 * PATERR models (Even, 03/12/2026): two pairs of plaster models, one shown at a time. Each pair runs
 * from the photo to the same pair in 3D in the studio, then to its place in the showroom. The tabs
 * above swap the pair; the other one is hidden, so its images load only when it is asked for.
 */

function setupSwitch(root) {
    const tabs = [...root.querySelectorAll('[data-models-tab]')];
    const pairs = [...root.querySelectorAll('[data-models-pair]')];
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            const key = tab.dataset.modelsTab;
            pairs.forEach(pair => { pair.hidden = pair.dataset.modelsPair !== key; });
            tabs.forEach(other => {
                const active = other === tab;
                other.classList.toggle('is-active', active);
                other.setAttribute('aria-pressed', String(active));
            });
        });
    });
}

export function initPaterrModels() {
    document.querySelectorAll('[data-models-switch]').forEach(setupSwitch);
}
