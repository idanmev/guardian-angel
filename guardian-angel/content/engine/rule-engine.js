import { hoursUntilDeparture, freeWindowOpensAt } from './timezone.js';

/**
 * GUARDIAN ANGEL - RULE ENGINE
 * Pure function decision logic. ZERO UI dependencies.
 * 
 * @param {Object} flightData 
 * @param {number|null} flightData.departureUTC
 * @param {string} flightData.originIATA
 * @param {string} flightData.flightNumber
 * @param {string|null} flightData.fareClass
 * @param {Object} airlineRule - Rule object from airlines.json
 * @param {number} nowUTC - Date.now()
 * @param {Object} airportsMap - Airport timezone map
 * @returns {Object} Decision object
 */
export function evaluate(flightData, airlineRule, nowUTC, airportsMap) {
    // Default decision: do nothing
    const decision = {
        action: "none",
        shouldBlock: false,
        hoursRemaining: null,
        freeWindowOpensAt: null,
        estimatedSavings: null,
        message: null,
        confidence: "low"
    };

    // Step 1: Guardian Enabled Check
    if (airlineRule.guardianEnabled === false) {
        decision.action = "pretick_scan";
        decision.confidence = "high";
        return decision;
    }

    // Step 2: Flight Data Validity Check
    if (!flightData.departureUTC) {
        decision.action = "none";
        decision.confidence = "low";
        return decision;
    }

    // Step 3: Fare Class Limitation Check
    if (airlineRule.fareLimitations && airlineRule.fareLimitations.length > 0 && flightData.fareClass) {
        const normalizedFare = flightData.fareClass.toLowerCase().trim();
        if (!airlineRule.fareLimitations.includes(normalizedFare)) {
            decision.action = "none";
            decision.confidence = "medium";
            return decision;
        }
    }

    // Step 4: Hours Calculation
    const remaining = hoursUntilDeparture(flightData.departureUTC, nowUTC);
    if (remaining < 0) {
        // Flight departed
        decision.action = "none";
        decision.confidence = "high";
        return decision;
    }

    // Format Estimated Savings
    const symbol = airlineRule.currency === "ILS" ? "₪" : "€";
    const savings = `${symbol}${airlineRule.minSavingsEstimate}`;
    decision.estimatedSavings = savings;

    // Step 5: Core Decision Logic
    if (airlineRule.waitRequired === true) {
        // User MUST wait for free window (e.g., Wizz, Arkia)
        if (remaining > airlineRule.freeWindowHours) {
            // Too early - BLOCK
            decision.action = "guardian_wait";
            decision.shouldBlock = true;
            decision.hoursRemaining = remaining;
            decision.freeWindowOpensAt = freeWindowOpensAt(
                flightData.departureUTC,
                airlineRule.freeWindowHours,
                flightData.originIATA,
                airportsMap
            );
            decision.message = "guardian_title_wait";
            decision.confidence = "high";
        } else {
            // Free window is OPEN - let them check in
            decision.action = "none";
            decision.shouldBlock = false;
            decision.confidence = "high";
        }
    } else {
        // User does NOT need to wait (Ryanair, EasyJet - free option exists but is buried)
        if (airlineRule.trapType === "buried_option") {
            decision.action = "guardian_buried";
            decision.shouldBlock = false;
            decision.message = "guardian_title_buried";
            decision.confidence = "medium";
        } else {
            // Logic for airlines like El Al (handled in Step 1) or fallbacks
            decision.action = "pretick_scan";
            decision.shouldBlock = false;
            decision.confidence = "high";
        }
    }

    return decision;
}
