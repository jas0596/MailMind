/**
 * MailMind — Service Worker (Background Script)
 * Manifest V3 event-driven background script.
 * Handles: message routing, API calls, caching, side panel management.
 */

const API_BASE_URL = "http://localhost:8000/v1";
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

// ── Side Panel Configuration ───────────────────────────────────────

// Open side panel when extension icon is clicked
chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((e) => console.error("[MailMind] SidePanel config error:", e));

// ── Message Router ─────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    switch (message.type) {
        case "MAILMIND_EMAIL_DETECTED":
            handleEmailDetected(message.data, sender.tab?.id);
            return false; // Async handled via side panel messaging

        case "MAILMIND_NO_EMAIL":
            // Forward to side panel
            broadcastToSidePanel({ type: "NO_EMAIL" });
            return false;

        case "MAILMIND_ANALYZE_REQUEST":
            handleAnalyzeRequest(message.data)
                .then((result) => sendResponse({ success: true, data: result }))
                .catch((err) => sendResponse({ success: false, error: err.message }));
            return true; // Indicates async response

        case "MAILMIND_BATCH_ANALYZE":
            handleBatchAnalyze(message.data, sender.tab?.id)
                .then((result) => sendResponse({ success: true, data: result }))
                .catch((err) => sendResponse({ success: false, error: err.message }));
            return true;

        case "MAILMIND_SEARCH_REQUEST":
            handleSearchRequest(message.data)
                .then((result) => sendResponse({ success: true, data: result }))
                .catch((err) => sendResponse({ success: false, error: err.message }));
            return true;

        case "MAILMIND_GET_AUTH_STATUS":
            getAuthStatus()
                .then((status) => sendResponse(status))
                .catch((err) => sendResponse({ authenticated: false }));
            return true;

        case "MAILMIND_SIGN_IN":
            handleSignIn()
                .then((user) => sendResponse({ success: true, user }))
                .catch((err) => sendResponse({ success: false, error: err.message }));
            return true;

        case "MAILMIND_SIGN_OUT":
            handleSignOut()
                .then(() => sendResponse({ success: true }))
                .catch((err) => sendResponse({ success: false, error: err.message }));
            return true;

        case "MAILMIND_TRIGGER_SYNC":
            handleTriggerSync()
                .then((result) => sendResponse({ success: true, data: result }))
                .catch((err) => sendResponse({ success: false, error: err.message }));
            return true;

        case "MAILMIND_OPEN_EMAIL":
            handleOpenEmail(message.data)
                .then(() => sendResponse({ success: true }))
                .catch((err) => sendResponse({ success: false, error: err.message }));
            return true;

        default:
            return false;
    }
});

// ── Handlers ───────────────────────────────────────────────────────

/**
 * When content script detects a new email, check cache or analyze.
 */
async function handleEmailDetected(emailData, tabId) {
    try {
        const messageId = emailData.message_id || emailData.gmail_message_id;
        const provider = emailData.provider || "GMAIL";

        // Check cache
        const cached = await getCachedAnalysis(messageId, provider);
        if (cached) {
            broadcastToSidePanel({
                type: "ANALYSIS_RESULT",
                data: cached,
                fromCache: true,
            });
            return;
        }

        // Notify side panel that analysis is loading
        broadcastToSidePanel({
            type: "ANALYSIS_LOADING",
            data: { subject: emailData.subject, sender: emailData.sender_name },
        });

        // Call backend
        const result = await analyzeEmail(emailData);

        // Cache result
        await cacheAnalysis(messageId, provider, result);

        // Send to side panel
        broadcastToSidePanel({
            type: "ANALYSIS_RESULT",
            data: result,
            fromCache: false,
        });
    } catch (error) {
        console.error("[MailMind] Analysis error:", error);
        broadcastToSidePanel({
            type: "ANALYSIS_ERROR",
            error: error.message,
        });
    }
}

/**
 * Explicit analysis request from the side panel.
 */
async function handleAnalyzeRequest(emailData) {
    return analyzeEmail(emailData);
}

/**
 * Batch analysis of multiple emails.
 */
async function handleBatchAnalyze({ provider, emails }, tabId) {
    try {
        const token = await getSessionToken();
        if (!token) throw new Error("Not authenticated. Please sign in.");

        console.log(`[MailMind] Batch analyzing ${emails.length} emails from DOM list for ${provider}...`);

        const response = await fetch(`${API_BASE_URL}/analyze/batch`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ emails }),
        });

        if (!response.ok) {
            throw new Error(`Batch analysis failed: ${response.status}`);
        }

        const results = await response.json();

        // Cache all results
        for (const result of results) {
            await cacheAnalysis(result.message_id, provider, result);
        }

        // Broadcast a cache update event to update sidepanel and content scripts
        broadcastToSidePanel({
            type: "BATCH_ANALYSIS_COMPLETE",
            provider,
            count: results.length,
        });

        // Also notify the sender tab so it can immediately draw the badges
        if (tabId) {
            chrome.tabs.sendMessage(tabId, {
                type: "MAILMIND_BATCH_COMPLETE",
                provider,
            }).catch(() => {});
        }

        return results;
    } catch (error) {
        console.error("[MailMind] Batch analysis handler error:", error);
        throw error;
    }
}

/**
 * Semantic search request from the side panel.
 */
async function handleSearchRequest({ query, filters, top_k }) {
    const token = await getSessionToken();
    if (!token) throw new Error("Not authenticated");

    const response = await fetch(`${API_BASE_URL}/search`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ query, filters, top_k: top_k || 10 }),
    });

    if (!response.ok) throw new Error(`Search failed: ${response.status}`);

    const result = await response.json();
    return result.data;
}

/**
 * Orchestrates a complete inbox sync.
 * Runs Gmail background API sync AND triggers content script DOM scans on ALL open mail tabs
 * (not just the active tab) so results appear in the sidepanel regardless of tab focus.
 */
async function handleTriggerSync() {
    try {
        console.log("[MailMind] handleTriggerSync called");

        const MAIL_PATTERNS = [
            "mail.google.com",
            "outlook.live.com",
            "outlook.office.com",
            "outlook.office365.com",
            "mail.yahoo.com",
        ];

        // 1. Background Gmail API sync (runs silently against the Gmail REST API)
        const gmailSyncPromise = syncGmailInbox();

        // 2. Find ALL open mail tabs and send a trigger to each content script
        const tabSyncPromise = new Promise((resolve) => {
            chrome.tabs.query({}, (allTabs) => {
                const mailTabs = (allTabs || []).filter(tab =>
                    tab.url && MAIL_PATTERNS.some(p => tab.url.includes(p))
                );

                if (mailTabs.length === 0) {
                    console.log("[MailMind] No open mail tabs found — skipping DOM scan.");
                    resolve(false);
                    return;
                }

                console.log(`[MailMind] Triggering DOM scan on ${mailTabs.length} mail tab(s)...`);

                const promises = mailTabs.map(tab =>
                    new Promise(res => {
                        chrome.tabs.sendMessage(tab.id, { type: "MAILMIND_TRIGGER_CHECK" }, (response) => {
                            // Suppress "no receiving end" errors (tab may not have the content script yet)
                            void chrome.runtime.lastError;
                            res(response || false);
                        });
                    })
                );

                Promise.allSettled(promises).then(() => resolve(true));
            });
        });

        await Promise.allSettled([gmailSyncPromise, tabSyncPromise]);

        // Notify the sidepanel that sync finished
        broadcastToSidePanel({ type: "INBOX_SYNC_COMPLETE" });
        return { success: true };
    } catch (e) {
        console.error("[MailMind] Trigger sync error:", e);
        throw e;
    }
}

/**
 * Deep links user to the original email message by provider.
 */
async function handleOpenEmail(email) {
    const { message_id, provider } = email;
    let url = "";

    const isFallbackId = message_id && message_id.startsWith("mm_");

    if (provider === "GMAIL") {
        url = isFallbackId 
            ? "https://mail.google.com/mail/u/0/#inbox" 
            : `https://mail.google.com/mail/u/0/#inbox/${message_id}`;
    } else if (provider === "OUTLOOK") {
        url = isFallbackId 
            ? "https://outlook.live.com/mail/0/" 
            : `https://outlook.live.com/mail/0/deeplink/read/${encodeURIComponent(message_id)}`;
    } else if (provider === "YAHOO") {
        url = isFallbackId 
            ? "https://mail.yahoo.com/" 
            : `https://mail.yahoo.com/d/folders/1/messages/${encodeURIComponent(message_id)}`;
    } else {
        url = "https://mail.google.com/mail/u/0/#inbox";
    }

    await chrome.tabs.create({ url });
}

// ── Auth Handlers ──────────────────────────────────────────────────

async function handleSignIn() {
    // Get Google token via chrome.identity
    const googleToken = await new Promise((resolve) => {
        chrome.identity.getAuthToken({ interactive: true }, (token) => {
            if (chrome.runtime.lastError) {
                console.warn(
                    "[MailMind Background] Google Auth failed (" +
                        chrome.runtime.lastError.message +
                        "). Falling back to mock session."
                );
                resolve("mock_developer_token");
            } else {
                resolve(token || "mock_developer_token");
            }
        });
    });

    // Exchange with backend
    const response = await fetch(`${API_BASE_URL}/auth/google`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ google_token: googleToken }),
    });

    if (!response.ok) throw new Error(`Auth failed: ${response.status}`);

    const data = await response.json();

    await chrome.storage.local.set({
        mailmind_session_token: data.session_token,
        mailmind_user_profile: data.user,
    });

    return data.user;
}

async function handleSignOut() {
    const token = await getSessionToken();
    if (token) {
        await fetch(`${API_BASE_URL}/auth/logout`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
    }

    // Remove cached Google token
    try {
        const googleToken = await new Promise((resolve) => {
            chrome.identity.getAuthToken({ interactive: false }, (token) => {
                resolve(token || null);
            });
        });
        if (googleToken) {
            await chrome.identity.removeCachedAuthToken({ token: googleToken });
        }
    } catch {
        // Best effort
    }

    await chrome.storage.local.remove([
        "mailmind_session_token",
        "mailmind_user_profile",
        "mailmind_analysis_cache",
    ]);
}

async function getAuthStatus() {
    const token = await getSessionToken();
    const stored = await chrome.storage.local.get("mailmind_user_profile");
    return {
        authenticated: !!token,
        user: stored.mailmind_user_profile || null,
    };
}

// ── API Calls ──────────────────────────────────────────────────────

async function analyzeEmail(emailData) {
    const token = await getSessionToken();
    if (!token) throw new Error("Not authenticated. Please sign in.");

    const response = await fetch(`${API_BASE_URL}/analyze`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(emailData),
    });

    if (response.status === 401) {
        await handleSignOut();
        throw new Error("Session expired. Please sign in again.");
    }

    if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.detail || `Analysis failed: ${response.status}`);
    }

    const result = await response.json();
    return result.data;
}

// ── Token Helpers ──────────────────────────────────────────────────

async function getSessionToken() {
    const stored = await chrome.storage.local.get("mailmind_session_token");
    return stored.mailmind_session_token || null;
}

// ── Cache Helpers ──────────────────────────────────────────────────

async function getCachedAnalysis(messageId, provider = "GMAIL") {
    try {
        const stored = await chrome.storage.local.get("mailmind_analysis_cache");
        const cache = stored.mailmind_analysis_cache || {};
        const cacheKey = `${provider}_${messageId}`;
        const entry = cache[cacheKey] || cache[messageId];

        if (entry && Date.now() - entry.timestamp < CACHE_TTL_MS) {
            return entry.data;
        }
        return null;
    } catch {
        return null;
    }
}

async function cacheAnalysis(messageId, provider, data) {
    try {
        const stored = await chrome.storage.local.get("mailmind_analysis_cache");
        const cache = stored.mailmind_analysis_cache || {};
        const cacheKey = `${provider}_${messageId}`;

        // Evict old entries (keep last 200)
        const keys = Object.keys(cache);
        if (keys.length > 200) {
            const sorted = keys.sort((a, b) => cache[a].timestamp - cache[b].timestamp);
            for (let i = 0; i < sorted.length - 200; i++) {
                delete cache[sorted[i]];
            }
        }

        cache[cacheKey] = { data, timestamp: Date.now() };
        await chrome.storage.local.set({ mailmind_analysis_cache: cache });
    } catch (e) {
        console.warn("[MailMind] Cache write failed:", e);
    }
}

// ── Side Panel Messaging ───────────────────────────────────────────

function broadcastToSidePanel(message) {
    chrome.runtime.sendMessage(message).catch(() => {
        // Side panel might not be open — that's ok
    });
}

// ── Background Sync ────────────────────────────────────────────────

async function getGoogleAuthToken() {
    return new Promise((resolve, reject) => {
        chrome.identity.getAuthToken({ interactive: false }, (token) => {
            if (chrome.runtime.lastError) {
                reject(chrome.runtime.lastError);
            } else {
                resolve(token);
            }
        });
    });
}

async function syncGmailInbox() {
    try {
        const token = await getSessionToken();
        if (!token) return; // Not signed into backend

        let googleToken;
        try {
            googleToken = await getGoogleAuthToken();
        } catch (e) {
            console.log("[MailMind] Cannot sync: Google auth required.", e);
            return;
        }

        console.log("[MailMind] Starting background inbox sync...");

        // Fetch recent messages (unread inbox messages only)
        const listRes = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages?q=in:inbox%20is:unread&maxResults=25", {
            headers: { Authorization: `Bearer ${googleToken}` }
        });
        if (!listRes.ok) throw new Error("Failed to fetch messages list");
        const listData = await listRes.json();
        const messages = listData.messages || [];

        const emailsToAnalyze = [];

        for (const msg of messages) {
            // Check if already cached
            const cached = await getCachedAnalysis(msg.id);
            if (cached) continue;

            // Fetch full message
            const msgRes = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${msg.id}?format=full`, {
                headers: { Authorization: `Bearer ${googleToken}` }
            });
            if (!msgRes.ok) continue;
            const msgData = await msgRes.json();

            // Parse headers
            const headers = msgData.payload.headers;
            const subjectObj = headers.find(h => h.name.toLowerCase() === 'subject');
            const fromObj = headers.find(h => h.name.toLowerCase() === 'from');
            const dateObj = headers.find(h => h.name.toLowerCase() === 'date');

            const subject = subjectObj ? subjectObj.value : "";
            const from = fromObj ? fromObj.value : "";
            const date = dateObj ? dateObj.value : new Date().toISOString();

            // Extract sender name and email from "Name <email@domain.com>"
            let senderName = from;
            let senderEmail = from;
            const emailMatch = from.match(/<(.+?)>/);
            if (emailMatch) {
                senderEmail = emailMatch[1];
                senderName = from.replace(/<.+?>/, '').trim();
            }

            // Extract body (simplified base64 decoding)
            let body = "";
            
            function decodeBase64Url(base64url) {
                // Handle node/browser differences gracefully; for extension, we can use atob
                try {
                    return decodeURIComponent(escape(atob(base64url.replace(/-/g, '+').replace(/_/g, '/'))));
                } catch(e) {
                    return atob(base64url.replace(/-/g, '+').replace(/_/g, '/'));
                }
            }

            if (msgData.payload.parts) {
                const textPart = msgData.payload.parts.find(p => p.mimeType === 'text/plain');
                if (textPart && textPart.body.data) {
                    body = decodeBase64Url(textPart.body.data);
                }
            } else if (msgData.payload.body && msgData.payload.body.data) {
                body = decodeBase64Url(msgData.payload.body.data);
            }

            emailsToAnalyze.push({
                message_id: msg.id,
                provider: "GMAIL",
                subject,
                sender_email: senderEmail,
                sender_name: senderName,
                body: body.substring(0, 5000), // Limit size
                timestamp: date
            });
        }

        if (emailsToAnalyze.length > 0) {
            console.log(`[MailMind] Analyzing ${emailsToAnalyze.length} new emails in batch...`);
            const backendRes = await fetch(`${API_BASE_URL}/analyze/batch`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({ emails: emailsToAnalyze })
            });

            if (backendRes.ok) {
                const backendData = await backendRes.json();
                for (const result of backendData) {
                    await cacheAnalysis(result.message_id, "GMAIL", result);
                }
                console.log("[MailMind] Batch analysis complete and cached.");
            } else {
                console.error("[MailMind] Batch analysis failed:", backendRes.status);
            }
        } else {
            console.log("[MailMind] Inbox sync complete: no new emails to analyze.");
        }
    } catch (err) {
        console.error("[MailMind] Background sync failed:", err);
    }
}

chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === "syncInbox") {
        syncGmailInbox();
    }
});

// ── Extension Install Event ────────────────────────────────────────

chrome.runtime.onInstalled.addListener((details) => {
    if (details.reason === "install") {
        console.log("[MailMind] Extension installed. Welcome!");
        // Set default preferences
        chrome.storage.local.set({
            mailmind_preferences: {
                theme: "dark",
                auto_analyze: true,
                notifications: true,
            },
        });
    }
    chrome.alarms.create("syncInbox", { periodInMinutes: 10 });
    syncGmailInbox();
});

chrome.runtime.onStartup.addListener(() => {
    syncGmailInbox();
});
