/**
 * Contact section: entrance animation, form validation and submission,
 * and copying the e-mail address.
 */

import { on, EVENTS, state } from './core/state.js';
import { gsapMissing, prefersReducedMotion } from './core/env.js';
import { onceVisible } from './core/loading.js';
import { tweenFromTo, finishCssTransitions } from './core/gsap-fallback.js';
import { t } from './i18n/i18n.js';

// Past this delay the request is treated as lost: the visitor gets an
// error and a usable form back instead of a button stuck on "sending".
const SUBMIT_TIMEOUT_MS = 15000;
const FORM_FEEDBACK_DURATION_MS = 5000;
const COPY_FEEDBACK_DURATION_MS = 2000;
// Deliberately loose: unusual but valid addresses must pass.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+$/;

// Shows a text of the dictionary. The element carries its key, so that a
// language switch translates whatever it shows at that moment.
function setText(element, key) {
    element.setAttribute('data-i18n', key);
    element.textContent = t(key);
}

function legacyCopy(text) {
    const previousFocus = document.activeElement;
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    let copied = false;
    try {
        copied = document.execCommand('copy');
    } catch {
        // Refused: the caller selects the address instead.
    }
    field.remove();
    if (previousFocus && previousFocus.focus) previousFocus.focus({ preventScroll: true });
    return copied;
}

// Resolves to true when the text reached the clipboard. The async API only
// exists in secure contexts and recent browsers, hence the legacy command.
function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(text).then(() => true, () => legacyCopy(text));
    }
    return Promise.resolve(legacyCopy(text));
}

function selectContents(element) {
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
}

function bindCopyEmail(link) {
    const feedback = link.nextElementSibling;
    const hasFeedback = Boolean(feedback) && feedback.classList.contains('copy-feedback');
    let feedbackTimer = null;

    function showCopyFeedback(copied) {
        feedback.classList.add('is-shown');
        // Once visible: screen readers do not announce a text that changes while hidden.
        requestAnimationFrame(() => setText(feedback, copied ? 'copied' : 'copy_manual'));
        clearTimeout(feedbackTimer);
        feedbackTimer = setTimeout(() => feedback.classList.remove('is-shown'), COPY_FEEDBACK_DURATION_MS);
    }

    link.addEventListener('click', event => {
        event.preventDefault();
        copyText(link.dataset.email).then(copied => {
            // Nothing could be copied: select the address so that the
            // visitor can copy it by hand, and say so.
            if (!copied) selectContents(link);
            if (hasFeedback) showCopyFeedback(copied);
        }).catch(error => console.error('[portfolio] e-mail address could not be copied:', error));
    });
}

/** Makes a click on the e-mail address copy it, with a short confirmation. */
export function initCopyEmail() {
    document.querySelectorAll('.js-copy-email').forEach(bindCopyEmail);
}

function animateContactReveal(homeContact) {
    const heading = homeContact.querySelector('.page-heading');
    const intro = homeContact.querySelector('.page-intro');
    const formElements = [...homeContact.querySelectorAll('.form-field'), homeContact.querySelector('.form-submit-wrap')];
    const infoBlocks = homeContact.querySelectorAll('.contact-block');

    // The tweens below must start from the resting style of their elements.
    finishCssTransitions([heading, intro, ...formElements, ...infoBlocks]);

    const timeline = gsap.timeline({ paused: true });

    timeline.fromTo(heading,
        { opacity: 0, y: 30 },
        { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out' },
    );
    timeline.fromTo(intro,
        { opacity: 0, y: 20 },
        { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out' },
        '-=0.6',
    );
    timeline.fromTo(formElements,
        { opacity: 0, y: 25 },
        { opacity: 1, y: 0, duration: 0.7, stagger: 0.12, ease: 'power3.out' },
        '-=0.5',
    );
    timeline.fromTo(infoBlocks,
        { opacity: 0, x: 20 },
        { opacity: 1, x: 0, duration: 0.7, stagger: 0.12, ease: 'power3.out' },
        '-=0.6',
    );

    // Played once, when the top of the block reaches 85 % of the screen.
    onceVisible(homeContact, () => timeline.play(), { rootMargin: '0px 0px -15% 0px' });
}

/**
 * Animates the contact block in when it scrolls into view. Under reduced
 * motion the block is left as the stylesheet shows it: fully visible.
 */
export function initContactReveal() {
    if (gsapMissing || prefersReducedMotion()) return;

    const homeContact = document.getElementById('home-contact');
    if (!homeContact) return;

    // Prepared the first time home is on display: on a hidden page, GSAP lays the document out
    // again for every element it reads (150 ms on a slow phone, 22/12/2026).
    let isPrepared = false;
    on(EVENTS.PAGE_SHOWN, ({ page }) => {
        if (isPrepared || page !== 'home') return;
        isPrepared = true;
        animateContactReveal(homeContact);
    });
}

// The form changes height (growing textarea, feedback message): the scroll
// length must follow.
function watchFormHeight(form) {
    new ResizeObserver(() => {
        if (state.scroll) state.scroll.resize();
    }).observe(form);
}

// Marks the fields in error and tells whether the form can be sent.
function validateFields({ nameEl, emailEl, messageEl }) {
    const invalidFields = [
        !nameEl.value.trim() && nameEl,
        !EMAIL_PATTERN.test(emailEl.value.trim()) && emailEl,
        !messageEl.value.trim() && messageEl,
    ].filter(Boolean);
    invalidFields.forEach(field => {
        field.classList.add('is-invalid');
        field.setAttribute('aria-invalid', 'true');
    });
    return invalidFields.length === 0;
}

// Form services send the success flag as a boolean, a string or a number.
function isRefusal(result) {
    const flag = result ? result.success : undefined;
    return ['false', '0'].includes(String(flag).toLowerCase());
}

// Resolves when the service accepted the message, rejects otherwise.
function sendForm(form, formData, signal) {
    return fetch(form.action, {
        method: 'POST',
        body: formData,
        headers: { Accept: 'application/json' },
        signal,
    }).then(response => {
        if (!response.ok) throw new Error('Network response was not ok.');
        // A 200 answer can still carry a refusal in its body. When the
        // body is not JSON, the status already checked is all there is.
        return response.json().catch(() => null);
    }).then(result => {
        if (isRefusal(result)) throw new Error('The form service refused the message.');
    });
}

function setSubmitLabel(button, key) {
    const label = button.querySelector('[data-i18n]');
    if (label) setText(label, key);
}

// The message is readable through its CSS class alone; the slide-in is an
// extra.
function createFeedback(feedback) {
    let clearTimer = null;

    function clear() {
        clearTimeout(clearTimer);
        feedback.classList.remove('form-feedback--success', 'form-feedback--error');
        feedback.removeAttribute('data-i18n');
        feedback.textContent = '';
    }

    function show(kind, key) {
        setText(feedback, key);
        feedback.classList.add(`form-feedback--${kind}`);
        tweenFromTo(feedback, { opacity: 0, y: -8 }, { opacity: 1, y: 0, duration: kind === 'success' ? 0.4 : 0.35 });
    }

    // A new attempt clears the message at once, which also cancels this
    // timer: left running, it would wipe the message of that attempt early.
    function clearLater() {
        clearTimeout(clearTimer);
        clearTimer = setTimeout(clear, FORM_FEEDBACK_DURATION_MS);
    }

    return { clear, show, clearLater };
}

function submitForm(form, submitBtn, feedback) {
    // Read before the button is disabled, like a native submission.
    const formData = new FormData(form);
    setSubmitLabel(submitBtn, 'form_sending');
    submitBtn.disabled = true;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), SUBMIT_TIMEOUT_MS);

    return sendForm(form, formData, controller.signal).then(() => {
        feedback.show('success', 'form_sent');
        form.reset();
    }).catch(error => {
        console.error('[portfolio] message could not be sent:',
            controller.signal.aborted ? 'the request timed out.' : error);
        feedback.show('error', 'form_failed');
    }).finally(() => {
        clearTimeout(timeoutId);
        setSubmitLabel(submitBtn, 'form_send');
        submitBtn.disabled = false;
        feedback.clearLater();
    });
}

/**
 * Validates and sends the contact form. Kept apart from the entrance
 * animation: the form must be intercepted even when the animation library
 * failed to load, otherwise the browser posts it natively and lands on the
 * raw JSON answer.
 */
export function initContactForm() {
    const form = document.getElementById('contact-form');
    const feedbackEl = document.getElementById('form-feedback');
    const submitBtn = document.getElementById('contact-submit');
    const fields = {
        nameEl: document.getElementById('contact-name'),
        emailEl: document.getElementById('contact-email'),
        messageEl: document.getElementById('contact-message'),
    };
    if (!form || !feedbackEl || !submitBtn || !Object.values(fields).every(Boolean)) return;

    watchFormHeight(form);
    const feedback = createFeedback(feedbackEl);

    form.addEventListener('submit', event => {
        event.preventDefault();
        // A submission is under way: Enter in a field does not go through the button.
        if (submitBtn.disabled) return;

        Object.values(fields).forEach(field => {
            field.classList.remove('is-invalid');
            field.removeAttribute('aria-invalid');
        });
        feedback.clear();

        if (!validateFields(fields)) {
            feedback.show('error', 'form_invalid');
            return;
        }

        submitForm(form, submitBtn, feedback);
    });
}
