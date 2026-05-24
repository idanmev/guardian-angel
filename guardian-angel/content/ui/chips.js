/**
 * GUARDIAN ANGEL - UI CHIPS
 * Renders small badges (chips) next to free options or pre-ticked warnings.
 * Uses Shadow DOM for isolation.
 */

/**
 * Detects if the strings object contains RTL content.
 */
function isRTL(strings) {
    const sample = strings.chip_free_label || strings.popup_title || '';
    return sample.charCodeAt(0) >= 0x590 && sample.charCodeAt(0) <= 0x5FF;
}

/**
 * Creates a base chip element with Shadow DOM and standard styles.
 */
function createBaseChip(strings, type, labelText, tooltipText) {
    const container = document.createElement('span');
    container.setAttribute('data-guardian-chip', 'true');
    container.style.display = 'inline-block';
    container.style.verticalAlign = 'middle';
    container.style.margin = '0 8px';

    const shadow = container.attachShadow({ mode: 'closed' });
    const rtl = isRTL(strings);
    const dir = rtl ? 'rtl' : 'ltr';

    const bgColor = type === 'free' ? '#22c55e' : '#ef4444';
    const textColor = 'white';

    shadow.innerHTML = `
        <style>
            .chip-wrapper {
                display: inline-flex;
                align-items: center;
                gap: 4px;
                background: ${bgColor};
                color: ${textColor};
                padding: 4px 8px;
                border-radius: 12px;
                font-family: inherit;
                font-size: 11px;
                font-weight: 700;
                line-height: normal;
                cursor: help;
                position: relative;
                direction: ${dir};
                user-select: none;
                z-index: 1000;
                box-shadow: 0 2px 4px rgba(0,0,0,0.1);
            }

            .chip-label {
                white-space: nowrap;
            }

            .dismiss-btn {
                background: rgba(0,0,0,0.1);
                border: none;
                color: white;
                border-radius: 50%;
                width: 14px;
                height: 14px;
                display: flex;
                align-items: center;
                justify-content: center;
                cursor: pointer;
                font-size: 10px;
                transition: background 150ms;
            }

            .dismiss-btn:hover {
                background: rgba(0,0,0,0.2);
            }

            /* Tooltip simple implementation */
            .chip-wrapper:hover::after {
                content: "${tooltipText}";
                position: absolute;
                bottom: 100%;
                left: 50%;
                transform: translateX(-50%);
                margin-bottom: 8px;
                background: #333;
                color: white;
                padding: 6px 10px;
                border-radius: 6px;
                font-size: 11px;
                font-weight: 400;
                width: 160px;
                text-align: center;
                pointer-events: none;
                opacity: 0.95;
            }
        </style>
        <div class="chip-wrapper" title="${tooltipText}">
            <span class="chip-label">${labelText}</span>
            <button class="dismiss-btn" title="Dismiss">×</button>
        </div>
    `;

    const dismissBtn = shadow.querySelector('.dismiss-btn');
    dismissBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        container.remove();
    });

    return container;
}

/**
 * Shows a green "Free Option" chip near the target element.
 */
export function showFreeOptionChip(targetElement, strings) {
    if (!targetElement) return null;

    const chip = createBaseChip(
        strings,
        'free',
        strings.chip_free_label || 'FREE',
        strings.chip_free_tooltip || ''
    );

    // Insertion: After the target element
    targetElement.insertAdjacentElement('afterend', chip);
    return chip;
}

/**
 * Shows a red "Pre-ticked" warning chip near the target element.
 */
export function showPreTickChip(targetElement, strings) {
    if (!targetElement) return null;

    const chip = createBaseChip(
        strings,
        'preticked',
        strings.chip_preticked_label || 'AUTO-ADDED',
        strings.chip_preticked_tooltip || ''
    );

    // Insertion: After the target element
    targetElement.insertAdjacentElement('afterend', chip);
    return chip;
}

/**
 * Removes all chips from the page.
 */
export function removeAllChips() {
    const chips = document.querySelectorAll('[data-guardian-chip]');
    chips.forEach(chip => chip.remove());
}
