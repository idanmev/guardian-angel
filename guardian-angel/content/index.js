/**
 * GUARDIAN ANGEL - ORCHESTRATOR
 * Wires together the analyzer, engine, and UI layers.
 * Handles SPA navigation and runtime coordination.
 */

import { extractFlightData, getExtractionConfidence } from './analyzer/extractor.js';
import { detectPageContext } from './analyzer/heuristic.js';
import { scanPreTickedItems } from './analyzer/pretick.js';
import { convertToUTC } from './engine/timezone.js';
import { evaluate } from './engine/rule-engine.js';
import { showGuardianOverlay, removeGuardianOverlay } from './ui/overlay.js';
import { showPreTickChip, removeAllChips } from './ui/chips.js';

const DEV_MODE = true;

// State
let airlinesMap = null;
let airportsMap = null;
let stringsEN = null;
let stringsHE = null;
let currentAirlineKey = null;
let currentAirlineRule = null;
let userLangOverride = null;
let navObserver = null;
let runTimeout = null;

// Hebrew airline keys
const HEBREW_AIRLINES = ['elal', 'arkia', 'israir'];

/**
 * Loads all required JSON data from the extension package.
 */
async function loadData() {
    try {
        const [airlines, airports, en, he] = await Promise.all([
            fetch(chrome.runtime.getURL('data/airlines.json')).then(r => r.json()),
            fetch(chrome.runtime.getURL('data/airports.json')).then(r => r.json()),
            fetch(chrome.runtime.getURL('data/i18n/en.json')).then(r => r.json()),
            fetch(chrome.runtime.getURL('data/i18n/he.json')).then(r => r.json())
        ]);

        airlinesMap = airlines;
        airportsMap = airports;
        stringsEN = en;
        stringsHE = he;

        // Load user language preference
        const storage = await chrome.storage.local.get('guardian-language');
        userLangOverride = storage['guardian-language'];

    } catch (e) {
        console.warn('[Guardian Angel] Failed to load data:', e);
    }
}

/**
 * Detects the current airline based on hostname.
 */
function detectAirline() {
    if (!airlinesMap) return;

    const hostname = window.location.hostname;
    const key = Object.keys(airlinesMap).find(k =>
        airlinesMap[k].domains.some(d => hostname.endsWith(d))
    );
    if (key) {
        currentAirlineKey = key;
        currentAirlineRule = airlinesMap[key];
    }
}

/**
 * Returns the appropriate strings object based on rules/preferences.
 */
function getStrings(airlineKey) {
    if (userLangOverride === 'he') return stringsHE;
    if (userLangOverride === 'en') return stringsEN;

    if (HEBREW_AIRLINES.includes(airlineKey)) return stringsHE;
    if (navigator.language.startsWith('he')) return stringsHE;

    return stringsEN;
}

/**
 * Handles the "Remind me" action.
 */
function handleRemind(flightData, strings) {
    if (!flightData.departureUTC) return;

    chrome.runtime.sendMessage({
        type: 'SET_REMINDER',
        payload: {
            airline: currentAirlineKey,
            airlineName: currentAirlineRule.domain,
            flightNumber: flightData.flightNumber || 'Unknown',
            departureUTC: flightData.departureUTC,
            originIATA: flightData.originIATA,
            freeWindowHours: currentAirlineRule.freeWindowHours,
            language: getStrings(currentAirlineKey) === stringsHE ? 'he' : 'en'
        }
    });

    // Show confirmation toast
    const toast = document.createElement('div');
    toast.style.cssText = `
        position: fixed; bottom: 24px; right: 24px;
        background: #22c55e; color: white;
        padding: 12px 20px; border-radius: 8px;
        font-family: system-ui, -apple-system, sans-serif;
        font-size: 14px; font-weight: 600;
        z-index: 2147483647; box-shadow: 0 4px 12px rgba(0,0,0,0.2);
        animation: slideUp 0.3s ease-out;
    `;
    toast.textContent = strings.reminder_set_title;
    document.body.appendChild(toast);

    // Add slideUp keyframes if not present (simple hack, or rely on transition usually)
    // For simplicity, just append.

    setTimeout(() => {
        toast.style.transition = 'opacity 0.5s';
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 500);
    }, 3000);
}

/**
 * Main pipeline functionality.
 */
function runGuardian() {
    if (!currentAirlineKey || !currentAirlineRule) return;

    try {
        // Step 1 — Check dismissal state
        const dismissKey = `guardian-dismissed-${currentAirlineKey}`;
        const dismissed = sessionStorage.getItem(dismissKey);
        if (dismissed) {
            const age = Date.now() - parseInt(dismissed, 10);
            if (age < 7200000) return; // 2 hours
        }

        // Step 2 — Detect page context
        const context = detectPageContext(
            document.body.innerText,
            window.location.pathname + window.location.search,
            currentAirlineKey
        );

        if (context.flow === 'payment') return; // SAFE ZONE
        if (context.flow === 'unknown' && context.confidence === 'low') return;

        // Step 3 — Extract flight data
        const pageText = document.body.innerText;

        if (DEV_MODE) {
            Date.now = () => new Date('2026-06-19T18:00:00Z').getTime();
        }

        const validIATACodes = Object.keys(airportsMap);

        const rawData = DEV_MODE
            ? {
                departureTime: "14:30", departureDate: "20/06/2026",
                originIATA: "BUD", flightNumber: "W6 2137",
                fareClass: "basic"
            }
            : extractFlightData(pageText, currentAirlineKey, validIATACodes);

        console.log('[Yosale] rawData:', rawData);
        // extraction confidence check could be used here if needed, but rule engine handles nulls

        // Step 4 — Convert to UTC
        let departureUTC = null;
        if (rawData.departureTime && rawData.departureDate && rawData.originIATA) {
            departureUTC = convertToUTC(
                rawData.departureDate,
                rawData.departureTime,
                rawData.originIATA,
                airportsMap
            );
        }

        // Step 5 — Build flightData object
        const flightData = {
            departureUTC,
            originIATA: rawData.originIATA,
            flightNumber: rawData.flightNumber,
            fareClass: rawData.fareClass
        };

        // Step 6 — Evaluate
        const decision = evaluate(
            flightData,
            currentAirlineRule,
            Date.now(),
            airportsMap
        );

        // Step 7 — Act on decision
        if (decision.action === 'none') {
            // Even if action is none, we might want to clean up if we previously showed things?
            // But SPA observer handles cleanup.
            return;
        }

        const strings = getStrings(currentAirlineKey);

        if (decision.action === 'guardian_wait' || decision.action === 'guardian_buried') {
            showGuardianOverlay(
                decision,
                strings,
                () => handleRemind(flightData, strings), // onRemind
                () => { } // onContinue
            );
        }

        if (decision.action !== 'none') {
            const pretickResult = scanPreTickedItems(currentAirlineRule);
            if (pretickResult.found) {
                pretickResult.items.forEach(item => {
                    // Only show if not already shown? 
                    // showPreTickChip checks? No, it just appends.
                    // But scanPreTickedItems filters by data-guardian-scanned.
                    // So we are safe.
                    showPreTickChip(item.element, strings);
                });
            }
        }

    } catch (e) {
        // Silent failure as per requirements
        // console.error(e); 
    }
}

/**
 * Initializes the extension.
 */
async function init() {
    await loadData();
    detectAirline();

    if (!currentAirlineKey) return;

    // Initial run
    runGuardian();

    // Start SPA observer
    let lastUrl = location.href;
    navObserver = new MutationObserver(() => {
        // Debounce runGuardian slightly or just wait for 800ms
        // The requirement says "setTimeout(runGuardian, 800)" on URL change
        // But also observing body for childList implies we want to catch re-renders

        const urlChanged = location.href !== lastUrl;

        if (urlChanged) {
            lastUrl = location.href;
            removeGuardianOverlay();
            removeAllChips();

            if (runTimeout) clearTimeout(runTimeout);
            runTimeout = setTimeout(runGuardian, 800);
        }
    });

    navObserver.observe(document.body, {
        subtree: true,
        childList: true
    });
}

// Start
init();
