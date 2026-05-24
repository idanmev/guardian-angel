/**
 * YOSALE - POPUP LOGIC
 * Handles language toggle and reminder management.
 */

let currentLang = 'en';
let strings = {};

/**
 * Fills template strings with placeholder values.
 */
function fillString(template, vars) {
    if (!template) return '';
    let result = template;
    for (const [key, value] of Object.entries(vars)) {
        result = result.replace(new RegExp(`\\{${key}\\}`, 'g'), value || '');
    }
    return result;
}

/**
 * Renders the list of active reminders.
 */
function renderReminders(reminders, strings, lang) {
    const list = document.getElementById('reminders-list');
    const emptyState = document.getElementById('empty-state');

    list.innerHTML = '';

    if (reminders.length === 0) {
        emptyState.style.display = 'block';
        return;
    }

    emptyState.style.display = 'none';

    const dateTimeFormat = new Intl.DateTimeFormat(
        lang === 'he' ? 'he-IL' : 'en-GB',
        {
            day: '2-digit', month: '2-digit',
            hour: '2-digit', minute: '2-digit'
        }
    );

    reminders.forEach(reminder => {
        const formattedTime = dateTimeFormat.format(new Date(reminder.alarmTime));

        const li = document.createElement('li');
        li.className = 'reminder-card';
        li.innerHTML = `
            <div class="reminder-airline">${reminder.airlineName}</div>
            <div class="reminder-flight">${reminder.flightNumber}</div>
            <span class="reminder-time">🔔 ${formattedTime}</span>
            <button class="cancel-btn" data-alarm="${reminder.alarmName}">
                ${strings.reminder_cancel || 'Cancel'}
            </button>
        `;
        list.appendChild(li);
    });
}

/**
 * Handles cancelling a reminder via event delegation.
 */
async function handleCancelClick(e) {
    if (!e.target.classList.contains('cancel-btn')) return;

    const alarmName = e.target.dataset.alarm;
    await chrome.runtime.sendMessage({
        type: 'CANCEL_REMINDER',
        payload: { alarmName }
    });

    const card = e.target.closest('.reminder-card');
    if (card) card.remove();

    const list = document.getElementById('reminders-list');
    const emptyState = document.getElementById('empty-state');
    if (list && list.children.length === 0) {
        emptyState.style.display = 'block';
    }
}

/**
 * Handles language toggle.
 */
async function handleLangToggle() {
    const newLang = currentLang === 'en' ? 'he' : 'en';
    await chrome.storage.local.set({ 'guardian-language': newLang });
    window.location.reload();
}

/**
 * Initialization sequence.
 */
async function init() {
    // 1. Load language
    const storage = await chrome.storage.local.get('guardian-language');
    currentLang = storage['guardian-language'] || 'en';

    // 2. Load i18n strings
    try {
        const [stringsEN, stringsHE] = await Promise.all([
            fetch(chrome.runtime.getURL('data/i18n/en.json')).then(r => r.json()),
            fetch(chrome.runtime.getURL('data/i18n/he.json')).then(r => r.json())
        ]);
        strings = currentLang === 'he' ? stringsHE : stringsEN;
    } catch (e) {
        console.error('[Yosale] Failed to load i18n strings', e);
        return;
    }

    // 3. Apply RTL if Hebrew
    if (currentLang === 'he') {
        document.body.setAttribute('dir', 'rtl');
    }

    // 4. Apply strings to static elements
    document.getElementById('title-text').textContent =
        strings.popup_title || 'Yosale';
    document.getElementById('reminders-title').textContent =
        strings.popup_reminders_title || 'Active Reminders';
    document.getElementById('empty-state').textContent =
        strings.popup_reminders_empty || 'No active reminders';
    document.getElementById('lang-toggle').textContent =
        strings.popup_language_toggle || (currentLang === 'en' ? 'עברית' : 'English');

    // Version
    const { version } = chrome.runtime.getManifest();
    document.getElementById('version-text').textContent =
        fillString(strings.popup_version || 'v{version}', { version });

    // 5. Get reminders from service worker
    const response = await chrome.runtime.sendMessage({ type: 'GET_REMINDERS' });
    const reminders = response?.reminders || [];

    // 6. Render
    renderReminders(reminders, strings, currentLang);

    // Event listeners (delegation)
    document.getElementById('lang-toggle').addEventListener('click', handleLangToggle);
    document.getElementById('reminders-list').addEventListener('click', handleCancelClick);
}

document.addEventListener('DOMContentLoaded', init);
