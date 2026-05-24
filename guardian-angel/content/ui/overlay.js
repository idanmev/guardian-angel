/**
 * GUARDIAN ANGEL - OVERLAY UI
 * Renders the Guardian intervention overlay in a closed Shadow DOM.
 */

let overlayContainer = null;
let countdownInterval = null;
let currentEscapeHandler = null;

/**
 * Fills template strings with placeholder values.
 * @param {string} template - String with {placeholder} syntax
 * @param {Object} vars - Key-value pairs for replacement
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
 * Detects if the strings object contains RTL content.
 */
function isRTL(strings) {
    const sample = strings.guardian_title_wait || strings.popup_title || '';
    return sample.charCodeAt(0) >= 0x590 && sample.charCodeAt(0) <= 0x5FF;
}

/**
 * Formats hours remaining as "Xh Ym"
 */
function formatTimeRemaining(hoursRemaining) {
    const hours = Math.floor(hoursRemaining);
    const minutes = Math.floor((hoursRemaining - hours) * 60);
    return `${hours}h ${minutes}m`;
}

/**
 * Shows the Guardian overlay.
 * 
 * @param {Object} decision - Decision object from rule-engine
 * @param {Object} strings - i18n strings object
 * @param {Function} onRemind - Callback for "Remind me" button
 * @param {Function} onContinue - Callback for "Continue anyway" button
 */
export function showGuardianOverlay(decision, strings, onRemind, onContinue) {
    // Remove existing overlay if present
    removeGuardianOverlay();

    // Create container and attach Shadow DOM
    overlayContainer = document.createElement('div');
    overlayContainer.id = 'guardian-angel-overlay';
    const shadow = overlayContainer.attachShadow({ mode: 'closed' });

    // Determine direction
    const rtl = isRTL(strings);
    const dir = rtl ? 'rtl' : 'ltr';

    // Build content based on decision type
    let titleKey, bodyKey, primaryBtnKey, secondaryBtnKey;
    let showTimer = false;
    let bodyVars = {};

    if (decision.action === 'guardian_wait') {
        titleKey = 'guardian_title_wait';
        bodyKey = 'guardian_body_wait';
        primaryBtnKey = 'guardian_cta_remind';
        secondaryBtnKey = 'guardian_cta_continue';
        showTimer = true;
        bodyVars = {
            time: decision.freeWindowOpensAt?.localTime || '?',
            date: decision.freeWindowOpensAt?.localDate || '?',
            savings: decision.estimatedSavings || '',
            currency: ''
        };
    } else if (decision.action === 'guardian_buried') {
        titleKey = 'guardian_title_buried';
        bodyKey = 'guardian_body_buried';
        primaryBtnKey = 'guardian_cta_show';
        secondaryBtnKey = 'guardian_cta_continue_buried';
        bodyVars = {
            savings: decision.estimatedSavings || '',
            currency: ''
        };
    } else {
        // Fallback for unexpected action
        return;
    }

    const title = strings[titleKey] || 'Guardian Angel';
    const body = fillString(strings[bodyKey] || '', bodyVars);
    const primaryBtn = strings[primaryBtnKey] || 'OK';
    const secondaryBtn = strings[secondaryBtnKey] || 'Dismiss';

    // Build HTML
    shadow.innerHTML = `
        <style>
            * {
                margin: 0;
                padding: 0;
                box-sizing: border-box;
            }
            
            #guardian-backdrop {
                position: fixed;
                top: 0;
                left: 0;
                width: 100vw;
                height: 100vh;
                background: rgba(0, 0, 0, 0.7);
                z-index: 2147483647;
                display: flex;
                align-items: center;
                justify-content: center;
                animation: fadeIn 200ms ease-out;
            }
            
            @keyframes fadeIn {
                from { opacity: 0; }
                to { opacity: 1; }
            }
            
            @keyframes slideUp {
                from { 
                    opacity: 0;
                    transform: translateY(20px);
                }
                to { 
                    opacity: 1;
                    transform: translateY(0);
                }
            }
            
            #guardian-modal {
                background: white;
                border-radius: 12px;
                max-width: 500px;
                width: 90%;
                box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3);
                animation: slideUp 250ms ease-out;
                overflow: hidden;
            }
            
            #guardian-header {
                background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                color: white;
                padding: 24px;
                text-align: center;
            }
            
            .guardian-icon {
                font-size: 48px;
                margin-bottom: 12px;
            }
            
            .guardian-title {
                font-size: 24px;
                font-weight: 700;
                margin: 0;
            }
            
            #guardian-body {
                padding: 24px;
            }
            
            .guardian-message {
                font-size: 16px;
                line-height: 1.6;
                color: #333;
                margin-bottom: 16px;
            }
            
            .guardian-savings {
                background: #f0fdf4;
                border: 2px solid #22c55e;
                border-radius: 8px;
                padding: 12px;
                font-size: 18px;
                font-weight: 600;
                color: #15803d;
                text-align: center;
                margin-bottom: 16px;
            }
            
            .guardian-timer {
                background: #fef3c7;
                border: 2px solid #f59e0b;
                border-radius: 8px;
                padding: 12px;
                font-size: 16px;
                font-weight: 600;
                color: #92400e;
                text-align: center;
            }
            
            #guardian-footer {
                padding: 0 24px 24px;
                display: flex;
                gap: 12px;
                flex-direction: ${rtl ? 'row-reverse' : 'row'};
            }
            
            .guardian-btn {
                flex: 1;
                padding: 14px 20px;
                border: none;
                border-radius: 8px;
                font-size: 16px;
                font-weight: 600;
                cursor: pointer;
                transition: all 150ms ease;
            }
            
            .guardian-btn-primary {
                background: #667eea;
                color: white;
            }
            
            .guardian-btn-primary:hover {
                background: #5568d3;
                transform: translateY(-1px);
                box-shadow: 0 4px 12px rgba(102, 126, 234, 0.4);
            }
            
            .guardian-btn-secondary {
                background: #f3f4f6;
                color: #6b7280;
            }
            
            .guardian-btn-secondary:hover {
                background: #e5e7eb;
            }
        </style>
        
        <div id="guardian-backdrop">
            <div id="guardian-modal" dir="${dir}">
                <div id="guardian-header">
                    <div class="guardian-icon">🛡️</div>
                    <h2 class="guardian-title">${title}</h2>
                </div>
                <div id="guardian-body">
                    <p class="guardian-message">${body}</p>
                    ${decision.estimatedSavings ? `<div class="guardian-savings">💰 ${decision.estimatedSavings}</div>` : ''}
                    ${showTimer ? `<div class="guardian-timer" id="timer-display">${formatTimeRemaining(decision.hoursRemaining || 0)} remaining</div>` : ''}
                </div>
                <div id="guardian-footer">
                    <button class="guardian-btn guardian-btn-primary" id="btn-primary">${primaryBtn}</button>
                    <button class="guardian-btn guardian-btn-secondary" id="btn-secondary">${secondaryBtn}</button>
                </div>
            </div>
        </div>
    `;

    // Event handlers
    const backdrop = shadow.getElementById('guardian-backdrop');
    const btnPrimary = shadow.getElementById('btn-primary');
    const btnSecondary = shadow.getElementById('btn-secondary');

    const handleDismiss = () => {
        // Store dismissal in sessionStorage
        sessionStorage.setItem(`guardian-dismissed-${decision.action}`, Date.now().toString());
        removeGuardianOverlay();
        if (onContinue) onContinue();
    };

    const handlePrimary = () => {
        sessionStorage.setItem(`guardian-dismissed-${decision.action}`, Date.now().toString());
        removeGuardianOverlay();
        if (decision.action === 'guardian_wait' && onRemind) {
            onRemind();
        } else if (decision.action === 'guardian_buried' && onRemind) {
            onRemind(); // In buried mode, "Show me" is also handled by onRemind
        }
    };

    btnPrimary.addEventListener('click', handlePrimary);
    btnSecondary.addEventListener('click', handleDismiss);
    backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) handleDismiss();
    });

    // Escape key handler
    currentEscapeHandler = (e) => {
        if (e.key === 'Escape') {
            handleDismiss();
        }
    };
    document.addEventListener('keydown', currentEscapeHandler);

    // Countdown timer (if applicable)
    if (showTimer && decision.hoursRemaining) {
        const timerDisplay = shadow.getElementById('timer-display');
        let remaining = decision.hoursRemaining;

        countdownInterval = setInterval(() => {
            remaining -= 1 / 60; // Decrement by 1 minute
            if (remaining <= 0) {
                clearInterval(countdownInterval);
                timerDisplay.textContent = strings.timer_window_open || 'Free window is now open!';
            } else {
                timerDisplay.textContent = `${formatTimeRemaining(remaining)} remaining`;
            }
        }, 60000); // Update every 60 seconds
    }

    // Append to DOM
    document.body.appendChild(overlayContainer);
}

/**
 * Removes the Guardian overlay from the DOM.
 */
export function removeGuardianOverlay() {
    if (countdownInterval) {
        clearInterval(countdownInterval);
        countdownInterval = null;
    }

    if (currentEscapeHandler) {
        document.removeEventListener('keydown', currentEscapeHandler);
        currentEscapeHandler = null;
    }

    if (overlayContainer && overlayContainer.parentNode) {
        overlayContainer.parentNode.removeChild(overlayContainer);
        overlayContainer = null;
    }
}
