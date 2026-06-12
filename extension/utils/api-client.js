/**
 * MailMind — API Client
 * Wraps all backend API calls with authentication, caching, and error handling.
 */

import { API_ENDPOINTS, STORAGE_KEYS, CACHE_TTL_MS } from "./constants.js";
import { authManager } from "./auth.js";

class ApiClient {
    /**
     * Makes an authenticated request to the backend.
     * @param {string} url
     * @param {object} options — fetch options
     * @returns {Promise<object>} parsed JSON response
     */
    async _request(url, options = {}) {
        const token = await authManager.getSessionToken();
        if (!token) {
            throw new Error("Not authenticated. Please sign in.");
        }

        const headers = {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            ...(options.headers || {}),
        };

        const response = await fetch(url, { ...options, headers });

        if (response.status === 401) {
            // Token expired — force sign out
            await authManager.signOut();
            throw new Error("Session expired. Please sign in again.");
        }

        if (!response.ok) {
            const errorBody = await response.json().catch(() => ({}));
            throw new Error(errorBody.detail || `API error: ${response.status}`);
        }

        return response.json();
    }

    // ── Analysis ───────────────────────────────────────────────────

    /**
     * Analyze a single email. Uses local cache if available.
     * @param {object} emailData — { gmail_message_id, subject, sender_email, sender_name, body, timestamp }
     * @returns {Promise<object>} analysis result
     */
    async analyzeEmail(emailData) {
        // Check cache first
        const provider = emailData.provider || "GMAIL";
        const msgId = emailData.message_id || emailData.gmail_message_id;
        const cached = await this._getCachedAnalysis(msgId, provider);
        if (cached) return cached;

        const result = await this._request(API_ENDPOINTS.ANALYZE, {
            method: "POST",
            body: JSON.stringify(emailData),
        });

        // Cache the result
        await this._cacheAnalysis(msgId, provider, result.data);

        return result.data;
    }

    /**
     * Analyze multiple emails in batch.
     * @param {Array<object>} emails
     * @returns {Promise<Array<object>>}
     */
    async analyzeBatch(emails) {
        const result = await this._request(API_ENDPOINTS.ANALYZE_BATCH, {
            method: "POST",
            body: JSON.stringify({ emails }),
        });
        return result.data;
    }

    /**
     * Get a previously cached analysis by message ID and provider.
     * @param {string} messageId
     * @param {string} provider
     * @returns {Promise<object|null>}
     */
    async getAnalysis(messageId, provider = "GMAIL") {
        try {
            const result = await this._request(
                `${API_ENDPOINTS.ANALYZE}/${encodeURIComponent(provider)}/${encodeURIComponent(messageId)}`
            );
            return result.data;
        } catch {
            return null;
        }
    }

    // ── Semantic Search ────────────────────────────────────────────

    /**
     * Perform semantic search across analyzed emails.
     * @param {string} query
     * @param {object} filters — { category, priority_level, date_from, date_to }
     * @param {number} topK — max results
     * @returns {Promise<Array<object>>}
     */
    async searchEmails(query, filters = {}, topK = 10) {
        const result = await this._request(API_ENDPOINTS.SEARCH, {
            method: "POST",
            body: JSON.stringify({ query, filters, top_k: topK }),
        });
        return result.data;
    }

    // ── Analytics ──────────────────────────────────────────────────

    /**
     * Get dashboard summary statistics.
     * @returns {Promise<object>}
     */
    async getAnalyticsSummary() {
        const result = await this._request(API_ENDPOINTS.ANALYTICS_SUMMARY);
        return result.data;
    }

    /**
     * Get category breakdown data.
     * @returns {Promise<object>}
     */
    async getCategoryBreakdown() {
        const result = await this._request(API_ENDPOINTS.ANALYTICS_CATEGORIES);
        return result.data;
    }

    /**
     * Get priority timeline data.
     * @returns {Promise<object>}
     */
    async getTimeline() {
        const result = await this._request(API_ENDPOINTS.ANALYTICS_TIMELINE);
        return result.data;
    }

    // ── Health ─────────────────────────────────────────────────────

    /**
     * Check if the backend is reachable.
     * @returns {Promise<boolean>}
     */
    async healthCheck() {
        try {
            const response = await fetch(API_ENDPOINTS.HEALTH);
            return response.ok;
        } catch {
            return false;
        }
    }

    // ── Cache Helpers ──────────────────────────────────────────────

    async _getCachedAnalysis(messageId, provider = "GMAIL") {
        try {
            const stored = await chrome.storage.local.get(STORAGE_KEYS.ANALYSIS_CACHE);
            const cache = stored[STORAGE_KEYS.ANALYSIS_CACHE] || {};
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

    async _cacheAnalysis(messageId, provider, data) {
        try {
            const stored = await chrome.storage.local.get(STORAGE_KEYS.ANALYSIS_CACHE);
            const cache = stored[STORAGE_KEYS.ANALYSIS_CACHE] || {};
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
            await chrome.storage.local.set({ [STORAGE_KEYS.ANALYSIS_CACHE]: cache });
        } catch (e) {
            console.warn("[MailMind] Cache write failed:", e);
        }
    }
}

// Singleton export
export const apiClient = new ApiClient();
