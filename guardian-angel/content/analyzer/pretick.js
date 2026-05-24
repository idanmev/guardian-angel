/**
 * GUARDIAN ANGEL - PRE-TICK SCANNER
 * Scans for pre-ticked checkboxes and radio buttons matching upsell patterns.
 * Interacts with DOM for reading states but NEVER modifies existing elements.
 */

/**
 * Scans the page for pre-ticked items matching the airline's patterns.
 * 
 * @param {Object} airlineRule - The airline rule object from airlines.json
 * @returns {Object} { found: boolean, items: Array }
 */
export function scanPreTickedItems(airlineRule) {
    const items = [];
    const patterns = airlineRule.preTickedPatterns || [];

    if (patterns.length === 0) return { found: false, items: [] };

    // Step 1: Query all checkboxes and radios
    const inputs = document.querySelectorAll('input[type="checkbox"], input[type="radio"]');

    inputs.forEach(input => {
        // Step 2 & 5: Check if pre-checked and not already scanned
        if (input.checked === true && !input.hasAttribute('data-guardian-scanned')) {

            // Step 5: Ignore if inside nav/header/footer
            if (input.closest('nav, header, footer')) return;

            // Step 3: Find human-readable label or context text
            let labelText = getLabelTextForInput(input);

            if (labelText && labelText.length >= 3) {
                const normalizedLabel = labelText.toLowerCase();

                // Step 4: Match against patterns
                for (const pattern of patterns) {
                    if (normalizedLabel.includes(pattern.toLowerCase())) {
                        items.push({
                            element: input,
                            labelText: labelText.substring(0, 100).trim(),
                            matchedPattern: pattern
                        });
                        break;
                    }
                }
            }

            // Step 6: Mark as processed to handle React/SPA re-renders
            input.setAttribute('data-guardian-scanned', 'true');
        }
    });

    return {
        found: items.length > 0,
        items
    };
}

/**
 * Helper to extract text describing an input element.
 * Tries labels, nearby containers, aria-labels, and siblings.
 */
function getLabelTextForInput(input) {
    // Strategy A: Native labels
    if (input.labels && input.labels.length > 0) {
        const text = input.labels[0].innerText;
        if (text) return text;
    }

    // Strategy B: Close label-like container
    const labelContainer = input.closest('[class*="label"], [class*="option"], label');
    if (labelContainer) {
        const text = labelContainer.innerText;
        if (text) return text;
    }

    // Strategy C: ARIA / placeholder attributes
    const ariaLabel = input.getAttribute('aria-label') ||
        input.getAttribute('title') ||
        input.getAttribute('placeholder');
    if (ariaLabel) return ariaLabel;

    // Strategy D: Next sibling text
    const nextElem = input.nextElementSibling;
    if (nextElem && nextElem.innerText) {
        return nextElem.innerText;
    }

    return "";
}
