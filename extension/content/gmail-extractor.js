/**
 * MailMind — Gmail Content Script
 * Injects into Gmail and extracts email data when a user opens an email.
 * Uses MutationObserver to detect Gmail navigation changes.
 */

(function () {
    "use strict";

    const MAILMIND_PREFIX = "[MailMind]";
    let currentEmailId = null;
    let debounceTimer = null;

    // ── DOM Selectors (multiple fallbacks for Gmail's unstable DOM) ──
    const SELECTORS = {
        // Email subject
        subject: [
            "h2.hP",
            'h2[data-thread-perm-id]',
            ".ha h2",
            '[role="heading"][tabindex="-1"]',
        ],
        // Sender email address
        senderEmail: [
            "span.gD",
            "span.go",
            '[email]',
            '.gD[email]',
        ],
        // Sender name
        senderName: [
            "span.gD",
            '.gD[name]',
            "span.go",
        ],
        // Email body
        body: [
            "div.a3s.aiL",
            "div.a3s",
            '[role="list"] div.a3s',
            ".ii.gt div.a3s",
        ],
        // Email date
        date: [
            "span.g3",
            'span[title][alt]',
            ".gH .gK span",
        ],
        // Email view container (to detect when an email is opened)
        emailView: [
            "div.nH.if",       // Main email pane
            'div[role="main"]',
            ".AO",
        ],
        // Message ID in DOM
        messageId: [
            '[data-legacy-message-id]',
            '[data-message-id]',
        ],
    };

    /**
     * Tries multiple selectors and returns the first match.
     */
    function querySelector(selectorsArray, root = document) {
        for (const selector of selectorsArray) {
            try {
                const el = root.querySelector(selector);
                if (el) return el;
            } catch {
                continue;
            }
        }
        return null;
    }

    /**
     * Extracts email data from the currently displayed Gmail message.
     * @returns {object|null} Extracted email data or null if not in email view
     */
    function extractEmailData() {
        // Check if we are in an email view
        const emailView = querySelector(SELECTORS.emailView);
        if (!emailView) return null;

        // Subject
        const subjectEl = querySelector(SELECTORS.subject);
        const subject = subjectEl ? subjectEl.textContent.trim() : "";

        // Sender email
        const senderEl = querySelector(SELECTORS.senderEmail);
        const senderEmail = senderEl
            ? senderEl.getAttribute("email") || senderEl.textContent.trim()
            : "";

        // Sender name
        const senderNameEl = querySelector(SELECTORS.senderName);
        const senderName = senderNameEl
            ? senderNameEl.getAttribute("name") || senderNameEl.textContent.trim()
            : "";

        // Body text (strip HTML)
        const bodyEl = querySelector(SELECTORS.body);
        let body = "";
        if (bodyEl) {
            body = bodyEl.innerText || bodyEl.textContent || "";
            body = body.trim().substring(0, 5000); // Limit to 5000 chars
        }

        // Date
        const dateEl = querySelector(SELECTORS.date);
        const timestamp = dateEl
            ? dateEl.getAttribute("title") || dateEl.textContent.trim()
            : new Date().toISOString();

        // Gmail message ID (from DOM attributes)
        let gmailMessageId = null;
        const msgIdEl = querySelector(SELECTORS.messageId);
        if (msgIdEl) {
            gmailMessageId =
                msgIdEl.getAttribute("data-legacy-message-id") ||
                msgIdEl.getAttribute("data-message-id");
        }

        // Generate a fallback ID from content hash if no DOM ID found
        if (!gmailMessageId) {
            gmailMessageId = hashString(subject + senderEmail + body.substring(0, 100));
        }

        if (!subject && !body) return null;

        return {
            gmail_message_id: gmailMessageId,
            message_id: gmailMessageId,
            provider: "GMAIL",
            subject,
            sender_email: senderEmail,
            sender_name: senderName,
            body,
            timestamp,
        };
    }

    /**
     * Simple string hash for generating fallback message IDs.
     */
    function hashString(str) {
        let hash = 0;
        for (let i = 0; i < str.length; i++) {
            const char = str.charCodeAt(i);
            hash = (hash << 5) - hash + char;
            hash |= 0;
        }
        return "mm_" + Math.abs(hash).toString(36);
    }

    /**
     * Called when the Gmail view changes (new email opened).
     * Extracts data and sends it to the service worker.
     */
    function onEmailViewChange() {
        const emailData = extractEmailData();

        if (!emailData) {
            // Not in an email view — notify side panel to show empty state
            chrome.runtime.sendMessage({
                type: "MAILMIND_NO_EMAIL",
            }).catch(() => {});
            return;
        }

        // Avoid re-processing the same email
        if (emailData.gmail_message_id === currentEmailId) return;
        currentEmailId = emailData.gmail_message_id;

        console.log(`${MAILMIND_PREFIX} Email detected:`, emailData.subject);

        // Send to service worker for analysis
        chrome.runtime.sendMessage({
            type: "MAILMIND_EMAIL_DETECTED",
            data: emailData,
        }).catch((err) => {
            console.warn(`${MAILMIND_PREFIX} Failed to send message:`, err);
        });
    }

    /**
     * Debounced handler — Gmail DOM mutates rapidly; we only act after mutations settle.
     */
    function debouncedCheck() {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
            onEmailViewChange();
            updateInboxUI();
        }, 600);
    }

    /**
     * Injects badges into the Gmail inbox list view.
     */
    function extractInboxRowData(row, msgId) {
        try {
            // Sender name/email
            const senderEl = row.querySelector('.yW span[email]') || row.querySelector('.yW');
            const sender_name = senderEl ? senderEl.textContent.trim() : "";
            const sender_email = senderEl ? (senderEl.getAttribute('email') || sender_name) : "";

            // Subject
            const subjectEl = row.querySelector('.bog') || row.querySelector('.y6');
            const subject = subjectEl ? subjectEl.textContent.trim() : "";

            // Snippet
            const snippetEl = row.querySelector('.y2');
            const body = snippetEl ? snippetEl.textContent.trim() : "";

            // Date
            const dateEl = row.querySelector('.xW');
            const timestamp = dateEl ? dateEl.textContent.trim() : new Date().toISOString();

            if (!subject && !body) return null;

            return {
                message_id: msgId,
                gmail_message_id: msgId,
                provider: "GMAIL",
                subject,
                sender_email,
                sender_name,
                body,
                timestamp
            };
        } catch (e) {
            console.warn(`${MAILMIND_PREFIX} Failed to extract row data:`, e);
            return null;
        }
    }

    function injectBadgeToRow(row, data) {
        if (row.querySelector('.mailmind-badge')) return;

        const badge = document.createElement('span');
        badge.className = 'mailmind-badge';
        badge.style.cssText = `
            display: inline-block;
            margin-right: 8px;
            padding: 2px 6px;
            border-radius: 4px;
            font-size: 11px;
            font-weight: 600;
            color: #fff;
            background-color: ${getCategoryColor(data.category)};
            vertical-align: middle;
        `;
        badge.textContent = `${data.category} (${data.priority_score})`;

        const subjectContainer = row.querySelector('.y6'); 
        if (subjectContainer) {
            subjectContainer.insertBefore(badge, subjectContainer.firstChild);
        }
    }

    async function updateInboxUI() {
        const rows = document.querySelectorAll('tr.zA');
        if (rows.length === 0) return;

        try {
            const stored = await chrome.storage.local.get("mailmind_analysis_cache");
            const cache = stored.mailmind_analysis_cache || {};

            const unanalyzedEmails = [];

            rows.forEach(row => {
                const msgId = row.getAttribute('data-legacy-message-id') || row.getAttribute('data-message-id');
                if (!msgId) return;

                const cacheKey = `GMAIL_${msgId}`;
                const analysis = cache[cacheKey] || cache[msgId];

                if (row.querySelector('.mailmind-badge')) return;

                if (!analysis || !analysis.data) {
                    const rowData = extractInboxRowData(row, msgId);
                    if (rowData) {
                        unanalyzedEmails.push(rowData);
                    }
                } else {
                    injectBadgeToRow(row, analysis.data);
                }
            });

            if (unanalyzedEmails.length > 0) {
                // Limit to 15 per batch to avoid overwhelming the backend
                const batch = unanalyzedEmails.slice(0, 15);
                console.log(`${MAILMIND_PREFIX} Batch analyzing ${batch.length} of ${unanalyzedEmails.length} unanalyzed emails...`);
                chrome.runtime.sendMessage({
                    type: "MAILMIND_BATCH_ANALYZE",
                    data: {
                        provider: "GMAIL",
                        emails: batch
                    }
                }).catch(() => {});
            }
        } catch (e) {
            console.warn(`${MAILMIND_PREFIX} UI update error:`, e);
        }
    }

    function getCategoryColor(category) {
        const colors = {
            "Action Required": "#d93025",
            "Meeting": "#188038",
            "Opportunity": "#1a73e8",
            "Financial": "#f29900",
            "Newsletter": "#80868b"
        };
        return colors[category] || "#5f6368";
    }

    /**
     * Sets up MutationObserver on Gmail's main content area.
     */
    function startObserver() {
        // Target the main Gmail content area
        const target = document.querySelector('div[role="main"]') || document.body;

        const observer = new MutationObserver((mutations) => {
            // Only trigger on significant DOM changes (child additions/removals)
            const significant = mutations.some(
                (m) => m.type === "childList" && m.addedNodes.length > 0
            );
            if (significant) {
                debouncedCheck();
            }
        });

        observer.observe(target, {
            childList: true,
            subtree: true,
        });

        console.log(`${MAILMIND_PREFIX} Observer started on Gmail.`);

        // Initial check in case user already has an email open or is in inbox
        setTimeout(() => {
            onEmailViewChange();
            updateInboxUI();
        }, 1500);
    }

    /**
     * Wait for Gmail to fully load before starting the observer.
     */
    function waitForGmail() {
        const checkInterval = setInterval(() => {
            const mainView =
                document.querySelector('div[role="main"]') ||
                document.querySelector(".AO");

            if (mainView) {
                clearInterval(checkInterval);
                console.log(`${MAILMIND_PREFIX} Gmail detected. Initializing...`);
                startObserver();
            }
        }, 1000);

        // Safety timeout: stop trying after 30 seconds
        setTimeout(() => clearInterval(checkInterval), 30000);
    }

    // Listen for manual check triggers and batch completion events.
    // Returns `true` to keep the message channel open for the async response.
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        const type = message.type;
        if (
            type === "MAILMIND_TRIGGER_CHECK" ||
            type === "MAILMIND_TRIGGER_SYNC" ||
            type === "MAILMIND_BATCH_COMPLETE"
        ) {
            console.log(`${MAILMIND_PREFIX} Update triggered:`, type);
            // Run both checks concurrently and reply when done
            Promise.allSettled([onEmailViewChange(), updateInboxUI()])
                .then(() => {
                    try { sendResponse({ success: true }); } catch (_) {}
                });
            return true; // Keep the channel open for the async sendResponse
        }
    });

    // ── Boot ───────────────────────────────────────────────────────
    if (document.readyState === "complete" || document.readyState === "interactive") {
        waitForGmail();
    } else {
        document.addEventListener("DOMContentLoaded", waitForGmail);
    }
})();
