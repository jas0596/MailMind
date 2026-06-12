/**
 * MailMind — Outlook (OWA) Content Script
 * Injects into Outlook Web App and extracts email data when a user opens an email.
 * Uses MutationObserver to detect navigation changes.
 */

(function () {
    "use strict";

    const MAILMIND_PREFIX = "[MailMind Outlook]";
    let currentEmailId = null;
    let debounceTimer = null;

    // ── DOM Selectors for Outlook (OWA) ──
    const SELECTORS = {
        // Email subject
        subject: [
            'div[data-app-section="ConversationThreadHeader"] h2',
            'div[role="heading"]',
            '[aria-label="Subject"]',
            'div[class*="subject"]',
            'h2',
        ],
        // Sender email address
        senderEmail: [
            '[data-email-address]',
            'span[title*="@"]',
            'button[data-unique-id]',
        ],
        // Sender name
        senderName: [
            'div[class*="senderName"]',
            'span[class*="sender"]',
            '[data-email-address]',
        ],
        // Email body
        body: [
            'div[class*="UniqueMessageBody"]',
            'div[class*="rps_"]',
            'div.allowTextSelection div[role="document"]',
            'div.allowTextSelection',
        ],
        // Email date
        date: [
            'div[class*="dateTime"]',
            'span[title*=","]',
            'span[class*="time"]',
        ],
        // Email view container (to detect when an email is opened)
        emailView: [
            'div[data-app-section="ConversationThread"]',
            'div.allowTextSelection',
            'div[role="main"]',
        ],
        // Message ID in DOM
        messageId: [
            '[data-unique-id]',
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
     * Extracts email data from the currently displayed Outlook message.
     * @returns {object|null} Extracted email data or null if not in email view
     */
    function extractEmailData() {
        const emailView = querySelector(SELECTORS.emailView);
        if (!emailView) return null;

        // Subject
        const subjectEl = querySelector(SELECTORS.subject);
        const subject = subjectEl ? subjectEl.textContent.trim() : "";

        // Sender email
        const senderEl = querySelector(SELECTORS.senderEmail);
        let senderEmail = "";
        if (senderEl) {
            senderEmail = senderEl.getAttribute("data-email-address") || 
                          senderEl.getAttribute("title") || 
                          senderEl.textContent.trim();
            // Clean up if it's title="name <email>"
            const match = senderEmail.match(/<(.+?)>/);
            if (match) senderEmail = match[1];
        }

        // Sender name
        const senderNameEl = querySelector(SELECTORS.senderName);
        let senderName = "";
        if (senderNameEl) {
            senderName = senderNameEl.textContent.trim();
        }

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

        // Outlook message ID (from DOM attributes)
        let messageId = null;
        const msgIdEl = querySelector(SELECTORS.messageId);
        if (msgIdEl) {
            messageId = msgIdEl.getAttribute("data-unique-id") || msgIdEl.getAttribute("data-message-id");
        }

        if (!messageId) {
            messageId = hashString(subject + senderEmail + body.substring(0, 100));
        }

        if (!subject && !body) return null;

        return {
            gmail_message_id: messageId, // compatible fallback
            message_id: messageId,
            provider: "OUTLOOK",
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
     * Called when the Outlook view changes (new email opened).
     * Extracts data and sends it to the service worker.
     */
    function onEmailViewChange() {
        const emailData = extractEmailData();

        if (!emailData) {
            chrome.runtime.sendMessage({
                type: "MAILMIND_NO_EMAIL",
            }).catch(() => {});
            return;
        }

        if (emailData.message_id === currentEmailId) return;
        currentEmailId = emailData.message_id;

        console.log(`${MAILMIND_PREFIX} Email detected:`, emailData.subject);

        chrome.runtime.sendMessage({
            type: "MAILMIND_EMAIL_DETECTED",
            data: emailData,
        }).catch((err) => {
            console.warn(`${MAILMIND_PREFIX} Failed to send message:`, err);
        });
    }

    /**
     * Debounced handler.
     */
    function debouncedCheck() {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
            onEmailViewChange();
            updateInboxUI();
        }, 600);
    }

    /**
     * Injects badges into the Outlook inbox list view.
     */
    function extractInboxRowData(row, msgId) {
        try {
            // Subject
            const subjectEl = row.querySelector('span[class*="subject"]') || row.querySelector('div[class*="title"]') || row.querySelector('span[role="heading"]');
            const subject = subjectEl ? subjectEl.textContent.trim() : "";

            // Sender
            const senderEl = row.querySelector('span[class*="sender"]') || row.querySelector('[data-email-address]') || row.querySelector('button[data-unique-id]');
            let sender_name = senderEl ? senderEl.textContent.trim() : "";
            let sender_email = senderEl ? (senderEl.getAttribute('data-email-address') || senderEl.getAttribute('title') || sender_name) : "";
            const emailMatch = sender_email.match(/<(.+?)>/);
            if (emailMatch) sender_email = emailMatch[1];

            // Body preview (snippet)
            const snippetEl = row.querySelector('div[class*="preview"]') || row.querySelector('span[class*="preview"]') || row.querySelector('div[class*="bodySnippet"]') || row.querySelector('div[class*="body"]');
            const body = snippetEl ? snippetEl.textContent.trim() : "";

            // Date
            const dateEl = row.querySelector('div[class*="dateTime"]') || row.querySelector('span[class*="time"]');
            const timestamp = dateEl ? (dateEl.getAttribute('title') || dateEl.textContent.trim()) : new Date().toISOString();

            if (!subject && !body) return null;

            return {
                message_id: msgId,
                gmail_message_id: msgId,
                provider: "OUTLOOK",
                subject,
                sender_email,
                sender_name,
                body: body.substring(0, 1000),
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

        const subjectContainer = row.querySelector('span[class*="subject"]') || row.querySelector('div[class*="title"]') || row.querySelector('div[class*="subject"]'); 
        if (subjectContainer) {
            subjectContainer.insertBefore(badge, subjectContainer.firstChild);
        }
    }

    async function updateInboxUI() {
        const rows = document.querySelectorAll('div[role="listitem"], div[data-unique-id]');
        if (rows.length === 0) return;

        try {
            const stored = await chrome.storage.local.get("mailmind_analysis_cache");
            const cache = stored.mailmind_analysis_cache || {};

            const unanalyzedEmails = [];

            rows.forEach(row => {
                let msgId = row.getAttribute('data-unique-id') || row.getAttribute('data-message-id');
                if (!msgId) {
                    const subjectEl = row.querySelector('span[class*="subject"]');
                    const senderEl = row.querySelector('span[class*="sender"]');
                    if (subjectEl && senderEl) {
                        msgId = hashString(subjectEl.textContent.trim() + senderEl.textContent.trim());
                    }
                }

                if (!msgId) return;

                const cacheKey = `OUTLOOK_${msgId}`;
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
                console.log(`${MAILMIND_PREFIX} Batch analyzing ${unanalyzedEmails.length} unanalyzed emails...`);
                chrome.runtime.sendMessage({
                    type: "MAILMIND_BATCH_ANALYZE",
                    data: {
                        provider: "OUTLOOK",
                        emails: unanalyzedEmails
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
            "Meeting & Schedule": "#188038",
            "Opportunity": "#1a73e8",
            "Financial": "#f29900",
            "Updates & Notifications": "#80868b"
        };
        return colors[category] || "#5f6368";
    }

    /**
     * Sets up MutationObserver on Outlook's main content area.
     */
    function startObserver() {
        const target = document.querySelector('div[role="main"]') || document.body;

        const observer = new MutationObserver((mutations) => {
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

        console.log(`${MAILMIND_PREFIX} Observer started.`);

        setTimeout(() => {
            onEmailViewChange();
            updateInboxUI();
        }, 1500);
    }

    function waitForOutlook() {
        const checkInterval = setInterval(() => {
            const mainView = document.querySelector('div[role="main"]') || 
                             document.querySelector('div[data-app-section="ConversationThread"]') ||
                             document.body;
            if (mainView) {
                clearInterval(checkInterval);
                console.log(`${MAILMIND_PREFIX} Detected. Initializing...`);
                startObserver();
            }
        }, 1000);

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
            Promise.allSettled([onEmailViewChange(), updateInboxUI()])
                .then(() => {
                    try { sendResponse({ success: true }); } catch (_) {}
                });
            return true;
        }
    });

    // Boot
    if (document.readyState === "complete" || document.readyState === "interactive") {
        waitForOutlook();
    } else {
        document.addEventListener("DOMContentLoaded", waitForOutlook);
    }
})();
