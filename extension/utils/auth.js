/**
 * MailMind — Authentication Manager
 * Handles Google OAuth via chrome.identity API and session management.
 */

import { API_ENDPOINTS, STORAGE_KEYS } from "./constants.js";

class AuthManager {
    constructor() {
        this._token = null;
        this._user = null;
    }

    /**
     * Initiates Google OAuth sign-in via Chrome identity API.
     * Exchanges the Google token with our backend for a session token.
     * @returns {Promise<object>} User profile data
     */
    async signIn(devEmail = null) {
        try {
            // Step 1: Get Google OAuth token via Chrome identity
            const googleToken = devEmail ? `mock_email:${devEmail}` : await this._getGoogleToken(true);

            if (!googleToken) {
                throw new Error("OAuth token not available. Please use Developer Sign In if local Google configuration is not set.");
            }

            // Step 2: Exchange with backend
            const response = await fetch(API_ENDPOINTS.AUTH_GOOGLE, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ google_token: googleToken }),
            });

            if (!response.ok) {
                throw new Error(`Auth failed: ${response.status}`);
            }

            const data = await response.json();

            // Step 3: Store session
            this._token = data.session_token;
            this._user = data.user;

            await chrome.storage.local.set({
                [STORAGE_KEYS.SESSION_TOKEN]: this._token,
                [STORAGE_KEYS.USER_PROFILE]: this._user,
            });

            return this._user;
        } catch (error) {
            console.error("[MailMind] Sign-in error:", error);
            throw error;
        }
    }

    /**
     * Signs out the user — clears stored tokens and revokes backend session.
     */
    async signOut() {
        try {
            const token = await this.getSessionToken();
            if (token) {
                await fetch(API_ENDPOINTS.AUTH_LOGOUT, {
                    method: "DELETE",
                    headers: { Authorization: `Bearer ${token}` },
                }).catch(() => {});
            }

            // Remove cached Google token
            const googleToken = await this._getGoogleToken(false);
            if (googleToken) {
                await chrome.identity.removeCachedAuthToken({ token: googleToken });
            }
        } catch (e) {
            // Best effort
        }

        this._token = null;
        this._user = null;

        await chrome.storage.local.remove([
            STORAGE_KEYS.SESSION_TOKEN,
            STORAGE_KEYS.USER_PROFILE,
            STORAGE_KEYS.ANALYSIS_CACHE,
            "mailmind_dev_email",
        ]);
    }

    /**
     * Retrieves the stored session token.
     * @returns {Promise<string|null>}
     */
    async getSessionToken() {
        if (this._token) return this._token;

        const stored = await chrome.storage.local.get(STORAGE_KEYS.SESSION_TOKEN);
        this._token = stored[STORAGE_KEYS.SESSION_TOKEN] || null;
        return this._token;
    }

    /**
     * Retrieves the stored user profile.
     * @returns {Promise<object|null>}
     */
    async getUserProfile() {
        if (this._user) return this._user;

        const stored = await chrome.storage.local.get(STORAGE_KEYS.USER_PROFILE);
        this._user = stored[STORAGE_KEYS.USER_PROFILE] || null;
        return this._user;
    }

    /**
     * Checks if the user is currently authenticated.
     * @returns {Promise<boolean>}
     */
    async isAuthenticated() {
        const token = await this.getSessionToken();
        return !!token;
    }

    /**
     * Fetches the current user profile from the backend.
     * @returns {Promise<object>}
     */
    async fetchProfile() {
        const token = await this.getSessionToken();
        if (!token) throw new Error("Not authenticated");

        const response = await fetch(API_ENDPOINTS.AUTH_ME, {
            headers: { Authorization: `Bearer ${token}` },
        });

        if (!response.ok) {
            if (response.status === 401) {
                await this.signOut();
                throw new Error("Session expired");
            }
            throw new Error(`Profile fetch failed: ${response.status}`);
        }

        const data = await response.json();
        this._user = data.user;
        await chrome.storage.local.set({ [STORAGE_KEYS.USER_PROFILE]: this._user });
        return this._user;
    }

    /**
     * Gets Google OAuth token from chrome.identity.
     * @param {boolean} interactive — If true, shows the sign-in popup
     * @returns {Promise<string>}
     * @private
     */
    _getGoogleToken(interactive = false) {
        return new Promise((resolve) => {
            chrome.identity.getAuthToken({ interactive }, (token) => {
                if (chrome.runtime.lastError) {
                    console.warn(
                        "[MailMind] Google Auth failed (" +
                            chrome.runtime.lastError.message +
                            "). Falling back to mock session for development."
                    );
                    
                    // Try to get Google Chrome Profile User Info first
                    chrome.identity.getProfileUserInfo({ accountStatus: "ANY" }, (userInfo) => {
                        if (userInfo && userInfo.email) {
                            resolve(`mock_email:${userInfo.email}`);
                        } else {
                            // Try to get manually entered email from storage
                            chrome.storage.local.get("mailmind_dev_email", (data) => {
                                const storedEmail = data.mailmind_dev_email;
                                if (storedEmail) {
                                    resolve(`mock_email:${storedEmail}`);
                                } else {
                                    resolve(null);
                                }
                            });
                        }
                    });
                } else {
                    resolve(token || "mock_developer_token");
                }
            });
        });
    }
}

// Singleton instance
export const authManager = new AuthManager();
