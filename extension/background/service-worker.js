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
        // Check cache
        const cached = await getCachedAnalysis(emailData.gmail_message_id);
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
        await cacheAnalysis(emailData.gmail_message_id, result);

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

async function getCachedAnalysis(gmailMessageId) {
    try {
        const stored = await chrome.storage.local.get("mailmind_analysis_cache");
        const cache = stored.mailmind_analysis_cache || {};
        const entry = cache[gmailMessageId];

        if (entry && Date.now() - entry.timestamp < CACHE_TTL_MS) {
            return entry.data;
        }
        return null;
    } catch {
        return null;
    }
}

async function cacheAnalysis(gmailMessageId, data) {
    try {
        const stored = await chrome.storage.local.get("mailmind_analysis_cache");
        const cache = stored.mailmind_analysis_cache || {};

        // Evict old entries (keep last 200)
        const keys = Object.keys(cache);
        if (keys.length > 200) {
            const sorted = keys.sort((a, b) => cache[a].timestamp - cache[b].timestamp);
            for (let i = 0; i < sorted.length - 200; i++) {
                delete cache[sorted[i]];
            }
        }

        cache[gmailMessageId] = { data, timestamp: Date.now() };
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
});
