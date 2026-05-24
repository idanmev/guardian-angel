/**
 * GUARDIAN ANGEL - PAGE HEURISTICS
 * Classifies the current page flow using URL patterns and text signals.
 */

const URL_PATTERNS = {
    checkin: [/\/check-in/i, /\/checkin/i, /\/online-check/i],
    seat_selection: [/\/seat/i, /\/seating/i],
    extras: [/\/extras/i, /\/bags/i, /\/options/i, /\/add-ons/i],
    payment: [/\/payment/i, /\/pay/i, /\/checkout/i]
};

const TEXT_SIGNALS = {
    checkin: [
        "check-in", "check in", "boarding pass", "passport", "document check",
        "צ'ק-אין", "כרטיס עלייה", "דרכון"
    ],
    seat_selection: [
        "choose your seat", "seat map", "window seat", "aisle seat",
        "בחר מושב", "מפת מושבים"
    ],
    extras: [
        "add baggage", "priority boarding", "travel insurance", "add to booking",
        "הוסף מזוודה", "ביטוח נסיעות"
    ],
    payment: [
        "total price", "pay now", "card number", "billing",
        "סה\"כ לתשלום", "שלם עכשיו"
    ]
};

/**
 * Detects the current page context/flow.
 * 
 * @param {string} pageText - document.body.innerText
 * @param {string} urlPath - window.location.pathname + window.location.search
 * @param {string} airlineKey - e.g. "wizzair"
 * @returns {Object} { flow, confidence, signals }
 */
export function detectPageContext(pageText, urlPath, airlineKey) {
    const result = {
        flow: "unknown",
        confidence: "low",
        signals: []
    };

    if (!pageText && !urlPath) return result;

    const lowerText = (pageText || "").toLowerCase();

    // 1. Check URL signals (Layer 1)
    let urlFlow = null;
    for (const [flow, patterns] of Object.entries(URL_PATTERNS)) {
        for (const pattern of patterns) {
            if (pattern.test(urlPath)) {
                urlFlow = flow;
                result.signals.push(`url:${pattern.source}`);
                break;
            }
        }
        if (urlFlow) break;
    }

    // SAFE ZONE: payment page — guardian stands down
    if (urlFlow === "payment") {
        return {
            flow: "payment",
            confidence: "high",
            signals: result.signals
        };
    }

    // 2. Check Text signals (Layer 2)
    const textMatches = {};
    for (const [flow, keywords] of Object.entries(TEXT_SIGNALS)) {
        textMatches[flow] = 0;
        for (const keyword of keywords) {
            if (lowerText.includes(keyword.toLowerCase())) {
                textMatches[flow]++;
                result.signals.push(`text:${keyword}`);
            }
        }
    }

    // Find best text match
    let bestTextFlow = null;
    let maxMatch = 0;
    for (const [flow, count] of Object.entries(textMatches)) {
        if (count > maxMatch) {
            maxMatch = count;
            bestTextFlow = flow;
        }
    }

    // SAFE ZONE check for text signals too
    if (bestTextFlow === "payment" && maxMatch >= 3) {
        return {
            flow: "payment",
            confidence: "medium",
            signals: result.signals
        };
    }

    // 3. Apply Confidence Rules
    if (urlFlow && bestTextFlow === urlFlow) {
        result.flow = urlFlow;
        result.confidence = "high";
    } else if (urlFlow) {
        result.flow = urlFlow;
        result.confidence = "high"; // URL match alone is high
    } else if (bestTextFlow) {
        result.flow = bestTextFlow;
        if (maxMatch >= 3) {
            result.confidence = "medium";
        } else if (maxMatch >= 1) {
            result.confidence = "low";
        }
    }

    return result;
}
