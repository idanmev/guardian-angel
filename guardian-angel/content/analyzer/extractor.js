/**
 * GUARDIAN ANGEL - FLIGHT DATA EXTRACTOR
 * Regex-based data extraction from visible page text.
 * ZERO DOM traversal beyond getting body text.
 */

const PATTERNS = {
    // TIME: HH:MM (00:00 - 23:59)
    // Must be standalone word boundary
    time: /\b([01]?\d|2[0-3]):([0-5]\d)\b/g,

    // DATE FORMATS
    // DD/MM/YYYY
    dateDMY: /\b(\d{2}\/\d{2}\/\d{4})\b/,
    // YYYY-MM-DD
    dateYMD: /\b(\d{4}-\d{2}-\d{2})\b/,
    // D Mon YYYY (e.g. 15 Mar 2025)
    dateDMonY: /\b(\d{1,2}\s(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s\d{4})\b/i,

    // PRICE CONTEXT TO AVOID
    // Stop scanning for time if we hit a price list
    priceStop: /[\€\$\₪]|EUR|ILS|USD/i,

    // IATA CONTEXT KEYWORDS
    // Origin must appear near these
    iataKeywords: [
        "from", "departs", "origin", "departure",
        "מ-", "מוצא", "עולים ב", "המראה"
    ],

    // FLIGHT NUMBERS
    flightNumbers: {
        wizzair: /\bW6\s?\d{3,4}\b/i,
        ryanair: /\bFR\s?\d{3,4}\b/i,
        easyjet: /\bU2\s?\d{3,4}\b/i,
        elal: /\bLY\s?\d{2,4}\b/i,
        arkia: /\bIZ\s?\d{2,4}\b/i,
        israir: /\b6H\s?\d{2,4}\b/i
    },

    // FARE CLASSES
    fareClasses: {
        basic: ["basic", "בייסיק"],
        flex: ["flex", "פלקס"],
        standard: ["standard", "סטנדרט"],
        plus: ["plus", "פלוס"],
        comfort: ["comfort", "קומפורט"]
    }
};

/**
 * Extracts flight data from raw page text.
 * 
 * @param {string} pageText - document.body.innerText
 * @param {string} airlineKey - 'wizzair', 'ryanair', etc.
 * @param {string[]} validIATACodes - List of supported airport codes
 * @returns {Object} Extracted data { departureTime, departureDate, originIATA, flightNumber, fareClass }
 */
export function extractFlightData(pageText, airlineKey, validIATACodes) {
    const result = {
        departureTime: null,
        departureDate: null,
        originIATA: null,
        flightNumber: null,
        fareClass: null
    };

    if (!pageText) return result;

    // 1. EXTRACT TIME
    // Find first HH:MM that occurs BEFORE any price context
    const priceIndex = pageText.search(PATTERNS.priceStop);
    const searchLimit = priceIndex > -1 ? priceIndex : pageText.length;
    // Limit text for time search to avoid arrival times listed later or prices intended as times
    const timeText = pageText.substring(0, searchLimit);

    const timeMatch = timeText.match(PATTERNS.time);
    if (timeMatch) {
        result.departureTime = timeMatch[0];
    }

    // 2. EXTRACT DATE
    // Try all 3 formats, take first valid match
    const dateMatch = pageText.match(PATTERNS.dateDMY) ||
        pageText.match(PATTERNS.dateYMD) ||
        pageText.match(PATTERNS.dateDMonY);
    if (dateMatch) {
        result.departureDate = dateMatch[0];
    }

    // 3. EXTRACT IATA
    // Filter strategy: Must be in validIATACodes AND near a keyword
    const iataRegex = /\b([A-Z]{3})\b/g;
    let match;
    while ((match = iataRegex.exec(pageText)) !== null) {
        const code = match[1];
        if (validIATACodes.includes(code)) {
            // Check context (200 chars before)
            const start = Math.max(0, match.index - 200);
            const context = pageText.substring(start, match.index).toLowerCase();

            const hasKeyword = PATTERNS.iataKeywords.some(kw => context.includes(kw.toLowerCase()));

            if (hasKeyword) {
                result.originIATA = code;
                break; // Stop at first valid match
            }
        }
    }

    // 4. EXTRACT FLIGHT NUMBER
    const fnRegex = PATTERNS.flightNumbers[airlineKey];
    if (fnRegex) {
        const fnMatch = pageText.match(fnRegex);
        if (fnMatch) {
            result.flightNumber = fnMatch[0].toUpperCase();
        }
    }

    // 5. EXTRACT FARE CLASS
    // Scan for keywords, normalize to standard keys
    const lowerText = pageText.toLowerCase();
    for (const [cls, keywords] of Object.entries(PATTERNS.fareClasses)) {
        if (keywords.some(kw => lowerText.includes(kw))) {
            result.fareClass = cls;
            break; // Take first match
        }
    }

    return result;
}

/**
 * Calculates a confidence score for the extraction.
 * 
 * @param {Object} flightData 
 * @returns {"high" | "medium" | "low"}
 */
export function getExtractionConfidence(flightData) {
    const fields = [
        flightData.departureTime,
        flightData.departureDate,
        flightData.originIATA,
        flightData.flightNumber
    ];

    const foundCount = fields.filter(f => f !== null).length;

    if (foundCount === 4) return "high";
    if (foundCount >= 2 && flightData.departureTime && flightData.departureDate) return "medium";
    return "low";
}
