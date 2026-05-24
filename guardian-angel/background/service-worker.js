/**
 * GUARDIAN ANGEL - BACKGROUND SERVICE WORKER
 * Manages reminders, alarms, and notifications.
 * Self-contained logic (no imports) to ensure stability.
 */

const REMINDERS_KEY = 'reminders';

// Hardcoded notification strings for stability
const NOTIFICATIONS = {
    en: {
        title: "Check-in now: {airline}",
        body: "Free check-in window opens at {time}!"
    },
    he: {
        title: "צ'ק-אין עכשיו: {airline}",
        body: "חלון הצ'ק-אין החינמי נפתח ב-{time}!"
    }
};

const AIRLINE_CHECKIN_URLS = {
    wizzair: "https://wizzair.com/check-in",
    ryanair: "https://www.ryanair.com/gb/en/trip/flights/select",
    easyjet: "https://www.easyjet.com/en/manage-booking",
    elal: "https://www.elal.com/eng/check-in",
    arkia: "https://www.arkia.co.il/check-in",
    israir: "https://www.israir.co.il/check-in"
};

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
 * Gets all active reminders from storage.
 */
async function getReminders() {
    const data = await chrome.storage.local.get(REMINDERS_KEY);
    return data[REMINDERS_KEY] || [];
}

/**
 * Saves the reminders array to storage.
 */
async function saveReminders(reminders) {
    await chrome.storage.local.set({ [REMINDERS_KEY]: reminders });
}

/**
 * Adds a new reminder.
 */
async function addReminder(reminder) {
    const reminders = await getReminders();
    reminders.push(reminder);
    await saveReminders(reminders);
}

/**
 * Removes a reminder by alarm name (ID).
 */
async function removeReminder(alarmName) {
    let reminders = await getReminders();
    reminders = reminders.filter(r => r.alarmName !== alarmName);
    await saveReminders(reminders);
}

/**
 * Cleans up expired reminders.
 */
async function cleanupExpiredReminders() {
    let reminders = await getReminders();
    const now = Date.now();
    const activeReminders = reminders.filter(r => r.departureUTC > now);

    if (activeReminders.length !== reminders.length) {
        await saveReminders(activeReminders);
    }
}

/**
 * Creates an alarm for a flight.
 */
async function scheduleAlarm(payload) {
    const {
        airline, airlineName, flightNumber,
        departureUTC, originIATA,
        freeWindowHours, language
    } = payload;

    // Calculate alarm time: 30 minutes BEFORE the window opens
    // Window opens at: departureUTC - (freeWindowHours * 3600000)
    // So alarm at: WindowOpenTime - 30min
    const windowOpenTime = departureUTC - (freeWindowHours * 3600000);
    const alarmTime = windowOpenTime - 1800000;

    // Unique name
    const alarmName = `guardian-${flightNumber}-${departureUTC}`;

    // If alarm time is in the past (window already open or about to),
    // we should probably notify immediately or just set it to now + 5s?
    // User spec says: "Fire notification immediately. Do NOT create alarm"

    if (alarmTime <= Date.now()) {
        fireNotification({
            airlineName,
            language,
            windowOpenTime,
            airlineKey: airline // Pass airline key for click handler
        });
        return;
    }

    // Create alarm
    await chrome.alarms.create(alarmName, { when: alarmTime });

    // Save state
    await addReminder({
        alarmName,
        airline,
        airlineName,
        flightNumber,
        departureUTC,
        originIATA,
        freeWindowHours,
        language,
        alarmTime,
        createdAt: Date.now()
    });
}

/**
 * Fires the actual notification.
 */
function fireNotification(context) {
    const { airlineName, language, windowOpenTime, airlineKey } = context;

    // Format time in user's local timezone
    const userLocale = language === 'he' ? 'he-IL' : 'en-US';
    const timeString = new Intl.DateTimeFormat(userLocale, {
        hour: '2-digit',
        minute: '2-digit',
        // timeZone: detected automatically
    }).format(new Date(windowOpenTime));

    const strings = NOTIFICATIONS[language] || NOTIFICATIONS.en;

    const title = fillString(strings.title, { airline: airlineName });
    const message = fillString(strings.body, { time: timeString });

    // Encode airline in ID: guardian|airline|timestamp
    const notificationId = `guardian|${airlineKey}|${Date.now()}`;

    chrome.notifications.create(notificationId, {
        type: 'basic',
        iconUrl: 'icons/icon128.png',
        title: title,
        message: message,
        priority: 2
    });
}

// -----------------------------------------------------------------------------
// EVENT LISTENERS
// -----------------------------------------------------------------------------

/**
 * Handle incoming messages from content scripts or popup.
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    (async () => {
        try {
            if (message.type === 'SET_REMINDER') {
                await scheduleAlarm(message.payload);
                sendResponse({ success: true });
            }
            else if (message.type === 'GET_REMINDERS') {
                await cleanupExpiredReminders();
                const reminders = await getReminders();
                sendResponse({ reminders });
            }
            else if (message.type === 'CANCEL_REMINDER') {
                await chrome.alarms.clear(message.payload.alarmName);
                await removeReminder(message.payload.alarmName);
                sendResponse({ success: true });
            }
        } catch (error) {
            console.error('[Guardian Worker] Error handling message:', error);
            sendResponse({ success: false, error: error.message });
        }
    })();
    return true; // Keep channel open for async response
});

/**
 * Handle alarm firing.
 */
chrome.alarms.onAlarm.addListener(async (alarm) => {
    if (!alarm.name.startsWith('guardian-')) return;

    const reminders = await getReminders();
    const reminder = reminders.find(r => r.alarmName === alarm.name);

    if (reminder) {
        const windowOpenTime = reminder.departureUTC - (reminder.freeWindowHours * 3600000);

        fireNotification({
            airlineName: reminder.airlineName,
            language: reminder.language,
            windowOpenTime: windowOpenTime,
            airlineKey: reminder.airline // Pass airline key
        });

        // Cleanup
        await removeReminder(alarm.name);
    }
});

/**
 * Handle notification clicks.
 * Opens the airline's check-in page.
 */
chrome.notifications.onClicked.addListener((notificationId) => {
    if (!notificationId.startsWith('guardian|')) return;

    const parts = notificationId.split('|');
    if (parts.length >= 2) {
        const airlineKey = parts[1];
        const url = AIRLINE_CHECKIN_URLS[airlineKey];

        if (url) {
            chrome.tabs.create({ url });
        }
    }

    // Clear notification after click
    chrome.notifications.clear(notificationId);
});
