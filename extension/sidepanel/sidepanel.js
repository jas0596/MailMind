/**
 * MailMind — Side Panel UI Controller
 */

import { authManager } from "../utils/auth.js";
import { apiClient } from "../utils/api-client.js";
import { CATEGORY_COLORS, PRIORITY_COLORS, STORAGE_KEYS } from "../utils/constants.js";

// DOM Elements
const elements = {
    splashScreen: document.getElementById("splash-screen"),
    authScreen: document.getElementById("auth-screen"),
    mainScreen: document.getElementById("main-screen"),
    btnSignIn: document.getElementById("btn-sign-in"),
    btnSignOut: document.getElementById("btn-sign-out"),
    btnSearchToggle: document.getElementById("btn-search-toggle"),
    btnDashboard: document.getElementById("btn-dashboard"),
    btnSettings: document.getElementById("btn-settings"),
    searchContainer: document.getElementById("search-container"),
    searchInput: document.getElementById("search-input"),
    btnSearchClose: document.getElementById("btn-search-close"),
    searchResults: document.getElementById("search-results"),
    contentArea: document.getElementById("content-area"),
    emptyState: document.getElementById("empty-state"),
    loadingState: document.getElementById("loading-state"),
    loadingSubject: document.getElementById("loading-subject"),
    errorState: document.getElementById("error-state"),
    errorMessage: document.getElementById("error-message"),
    btnRetry: document.getElementById("btn-retry"),
    analysisResult: document.getElementById("analysis-result"),
    
    // Cards & Badges
    cardCategory: document.getElementById("card-category"),
    categoryLabel: document.getElementById("category-label"),
    subcategoryLabel: document.getElementById("subcategory-label"),
    
    cardPriority: document.getElementById("card-priority"),
    priorityBar: document.getElementById("priority-bar"),
    priorityScore: document.getElementById("priority-score"),
    priorityLevel: document.getElementById("priority-level"),
    
    cardDeadline: document.getElementById("card-deadline"),
    deadlineDate: document.getElementById("deadline-date"),
    deadlineCountdown: document.getElementById("deadline-countdown"),
    
    cardSpam: document.getElementById("card-spam"),
    spamText: document.getElementById("spam-text"),
    spamBar: document.getElementById("spam-bar"),
    
    cardActions: document.getElementById("card-actions"),
    actionItemsList: document.getElementById("action-items-list"),
    
    cardSummary: document.getElementById("card-summary"),
    summaryText: document.getElementById("summary-text"),
    
    cardExplain: document.getElementById("card-explain"),
    explainText: document.getElementById("explain-text"),
    
    cardEntities: document.getElementById("card-entities"),
    entitiesContainer: document.getElementById("entities-container"),
    
    cacheIndicator: document.getElementById("cache-indicator"),
    userFooter: document.getElementById("user-footer"),
    userAvatar: document.getElementById("user-avatar"),
    userEmail: document.getElementById("user-email"),
};

// State
let currentEmail = null;
let currentAnalysis = null;
let searchDebounceTimer = null;

// Initialize
async function init() {
    // Show splash for a moment
    setTimeout(async () => {
        elements.splashScreen.classList.add("hidden");
        const authenticated = await authManager.isAuthenticated();
        if (authenticated) {
            showScreen("main");
            updateUserProfile();
        } else {
            showScreen("auth");
        }
    }, 1500);

    setupEventListeners();
}

// Setup Event Listeners
function setupEventListeners() {
    // Auth Actions
    elements.btnSignIn.addEventListener("click", handleSignIn);
    elements.btnSignOut.addEventListener("click", handleSignOut);

    // Header Actions
    elements.btnSearchToggle.addEventListener("click", toggleSearch);
    elements.btnSearchClose.addEventListener("click", closeSearch);
    elements.btnDashboard.addEventListener("click", openDashboard);
    elements.btnSettings.addEventListener("click", openSettings);
    elements.btnRetry.addEventListener("click", handleRetry);

    // Search input typing
    elements.searchInput.addEventListener("input", handleSearchInput);

    // Background listener for incoming analysis events
    chrome.runtime.onMessage.addListener((message) => {
        switch (message.type) {
            case "NO_EMAIL":
                showEmptyState();
                break;
            case "ANALYSIS_LOADING":
                showLoadingState(message.data);
                break;
            case "ANALYSIS_RESULT":
                renderAnalysis(message.data, message.fromCache);
                break;
            case "ANALYSIS_ERROR":
                showErrorState(message.error);
                break;
        }
    });
}

// Switch Screens
function showScreen(screen) {
    elements.authScreen.classList.add("hidden");
    elements.mainScreen.classList.add("hidden");

    if (screen === "auth") {
        elements.authScreen.classList.remove("hidden");
    } else if (screen === "main") {
        elements.mainScreen.classList.remove("hidden");
    }
}

// Update user details in footer
async function updateUserProfile() {
    try {
        const user = await authManager.getUserProfile();
        if (user) {
            elements.userAvatar.src = user.picture_url || "https://lh3.googleusercontent.com/a/default-user=s80-c";
            elements.userEmail.textContent = user.email;
        }
    } catch (err) {
        console.error("Failed to load user profile:", err);
    }
}

// Sign In Handler
async function handleSignIn() {
    elements.btnSignIn.disabled = true;
    elements.btnSignIn.innerHTML = "Connecting...";
    try {
        await authManager.signIn();
        showScreen("main");
        updateUserProfile();
    } catch (err) {
        alert("Sign in failed: " + err.message);
    } finally {
        elements.btnSignIn.disabled = false;
        elements.btnSignIn.innerHTML = `
            <svg width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
            Sign in with Google
        `;
    }
}

// Sign Out Handler
async function handleSignOut() {
    if (confirm("Are you sure you want to sign out?")) {
        await authManager.signOut();
        showScreen("auth");
    }
}

// Search Toggle
function toggleSearch() {
    elements.searchContainer.classList.toggle("hidden");
    if (!elements.searchContainer.classList.contains("hidden")) {
        elements.searchInput.focus();
    }
}

function closeSearch() {
    elements.searchContainer.classList.add("hidden");
    elements.searchInput.value = "";
    elements.searchResults.classList.add("hidden");
    elements.searchResults.innerHTML = "";
}

// Search Handler
function handleSearchInput() {
    clearTimeout(searchDebounceTimer);
    const query = elements.searchInput.value.trim();

    if (!query) {
        elements.searchResults.classList.add("hidden");
        elements.searchResults.innerHTML = "";
        return;
    }

    searchDebounceTimer = setTimeout(async () => {
        try {
            elements.searchResults.classList.remove("hidden");
            elements.searchResults.innerHTML = '<div class="search-result-item">Searching...</div>';
            
            const results = await apiClient.searchEmails(query);
            
            if (!results || results.length === 0) {
                elements.searchResults.innerHTML = '<div class="search-result-item">No results found</div>';
                return;
            }

            elements.searchResults.innerHTML = "";
            results.forEach((item) => {
                const el = document.createElement("div");
                el.className = "search-result-item";
                el.innerHTML = `
                    <div class="search-result-subject">${escapeHtml(item.subject)}</div>
                    <div class="search-result-meta">${escapeHtml(item.sender_name)} • ${escapeHtml(item.category)}</div>
                `;
                el.addEventListener("click", () => {
                    renderAnalysis(item, false);
                    closeSearch();
                });
                elements.searchResults.appendChild(el);
            });
        } catch (err) {
            elements.searchResults.innerHTML = `<div class="search-result-item" style="color:#FF6B6B">Error: ${escapeHtml(err.message)}</div>`;
        }
    }, 400);
}

// Action button placeholders
function openDashboard() {
    chrome.tabs.create({ url: chrome.runtime.getURL("dashboard/dashboard.html") });
}

function openSettings() {
    alert("MailMind Premium Settings\n\n- AI Model Optimization: ON\n- Real-time Scanning: ON\n- Theme: Slate Dark");
}

function handleRetry() {
    // Trigger re-check in content script
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs[0]) {
            chrome.tabs.sendMessage(tabs[0].id, { type: "MAILMIND_TRIGGER_CHECK" }).catch(() => {
                // If content script is not injected or active, tell them to refresh
                showErrorState("Please refresh Gmail to run analysis.");
            });
        }
    });
}

// State display helpers
function showEmptyState() {
    elements.emptyState.classList.remove("hidden");
    elements.loadingState.classList.add("hidden");
    elements.errorState.classList.add("hidden");
    elements.analysisResult.classList.add("hidden");
}

function showLoadingState(data = {}) {
    elements.emptyState.classList.add("hidden");
    elements.loadingState.classList.remove("hidden");
    elements.errorState.classList.add("hidden");
    elements.analysisResult.classList.add("hidden");
    elements.loadingSubject.textContent = data.subject || "Loading...";
}

function showErrorState(message) {
    elements.emptyState.classList.add("hidden");
    elements.loadingState.classList.add("hidden");
    elements.errorState.classList.remove("hidden");
    elements.analysisResult.classList.add("hidden");
    elements.errorMessage.textContent = message || "An unknown error occurred.";
}

// Render the AI Insights
async function renderAnalysis(data, fromCache) {
    currentAnalysis = data;
    elements.emptyState.classList.add("hidden");
    elements.loadingState.classList.add("hidden");
    elements.errorState.classList.add("hidden");
    elements.analysisResult.classList.remove("hidden");

    // Cache indicator
    if (fromCache) {
        elements.cacheIndicator.classList.remove("hidden");
    } else {
        elements.cacheIndicator.classList.add("hidden");
    }

    // Category Card Styling
    const category = data.category || "Updates & Notifications";
    const subcategory = data.subcategory || "";
    elements.categoryLabel.textContent = category;
    elements.subcategoryLabel.textContent = subcategory;
    elements.subcategoryLabel.style.display = subcategory ? "inline-block" : "none";

    const catStyle = CATEGORY_COLORS[category] || CATEGORY_COLORS["Updates & Notifications"];
    elements.cardCategory.style.borderLeft = `4px solid ${catStyle.text}`;
    elements.subcategoryLabel.style.background = catStyle.bg;
    elements.subcategoryLabel.style.color = catStyle.text;

    // Priority Card styling
    const score = data.priority_score ?? 50;
    const level = data.priority_level || "Medium";
    elements.priorityScore.textContent = `${score}%`;
    elements.priorityLevel.textContent = level;

    // Remove all old priority badge classes
    elements.priorityLevel.className = "priority-level badge";
    elements.priorityLevel.classList.add(`badge-${level.toLowerCase()}`);

    const prioColor = PRIORITY_COLORS[level] || PRIORITY_COLORS["Medium"];
    elements.priorityBar.style.width = `${score}%`;
    elements.priorityBar.style.background = prioColor.gradient;

    // Deadline card
    if (data.deadline && data.deadline.date) {
        elements.cardDeadline.classList.remove("hidden");
        elements.deadlineDate.textContent = data.deadline.text || data.deadline.date;

        // Compute deadline urgency class
        const daysLeft = getDaysUntil(data.deadline.date);
        elements.deadlineCountdown.className = "deadline-countdown";
        if (daysLeft < 0) {
            elements.deadlineCountdown.textContent = "Overdue!";
            elements.deadlineCountdown.classList.add("deadline-urgent");
        } else if (daysLeft === 0) {
            elements.deadlineCountdown.textContent = "Due today!";
            elements.deadlineCountdown.classList.add("deadline-urgent");
        } else if (daysLeft === 1) {
            elements.deadlineCountdown.textContent = "Due tomorrow!";
            elements.deadlineCountdown.classList.add("deadline-urgent");
        } else if (daysLeft <= 3) {
            elements.deadlineCountdown.textContent = `Due in ${daysLeft} days`;
            elements.deadlineCountdown.classList.add("deadline-urgent");
        } else if (daysLeft <= 7) {
            elements.deadlineCountdown.textContent = `Due in ${daysLeft} days`;
            elements.deadlineCountdown.classList.add("deadline-soon");
        } else {
            elements.deadlineCountdown.textContent = `Due in ${daysLeft} days`;
            elements.deadlineCountdown.classList.add("deadline-comfortable");
        }
    } else {
        elements.cardDeadline.classList.add("hidden");
    }

    // Spam Alert
    const spam = data.spam || {};
    if (spam.is_spam) {
        elements.cardSpam.classList.remove("hidden");
        const confPercent = Math.round((spam.confidence || 0) * 100);
        elements.spamText.textContent = `Spam / Suspicious Alert (${confPercent}% confidence)`;
        elements.spamBar.style.width = `${confPercent}%`;
    } else {
        elements.cardSpam.classList.add("hidden");
    }

    // Action Items list (with persistence)
    elements.actionItemsList.innerHTML = "";
    const actionItems = data.action_items || [];
    if (actionItems.length > 0) {
        elements.cardActions.classList.remove("hidden");
        
        // Retrieve checked state from storage
        const msgId = data.gmail_message_id;
        const storedCheckedKey = `checked_actions_${msgId}`;
        const storedCheckedData = await chrome.storage.local.get(storedCheckedKey);
        const checkedIndexes = storedCheckedData[storedCheckedKey] || [];

        actionItems.forEach((item, index) => {
            const li = document.createElement("li");
            li.className = "action-item";

            const isChecked = checkedIndexes.includes(index);

            const checkbox = document.createElement("div");
            checkbox.className = `action-checkbox ${isChecked ? "checked" : ""}`;

            const textSpan = document.createElement("span");
            textSpan.className = `action-text ${isChecked ? "completed" : ""}`;
            textSpan.textContent = item;

            checkbox.addEventListener("click", async () => {
                checkbox.classList.toggle("checked");
                textSpan.classList.toggle("completed");

                const nowChecked = checkbox.classList.contains("checked");
                let currentChecked = (await chrome.storage.local.get(storedCheckedKey))[storedCheckedKey] || [];
                
                if (nowChecked) {
                    if (!currentChecked.includes(index)) {
                        currentChecked.push(index);
                    }
                } else {
                    currentChecked = currentChecked.filter(idx => idx !== index);
                }

                await chrome.storage.local.set({ [storedCheckedKey]: currentChecked });
            });

            li.appendChild(checkbox);
            li.appendChild(textSpan);
            elements.actionItemsList.appendChild(li);
        });
    } else {
        elements.cardActions.classList.add("hidden");
    }

    // Summary Card
    elements.summaryText.textContent = data.summary || "No summary available.";

    // Explain Card
    elements.explainText.textContent = data.why_it_matters || "No explanation available.";

    // Entities
    elements.entitiesContainer.innerHTML = "";
    const entities = data.entities || {};
    let hasEntities = false;

    // Helper to add entity tag
    const addEntityTags = (list, type, emoji) => {
        if (list && list.length > 0) {
            hasEntities = true;
            list.forEach(val => {
                const tag = document.createElement("span");
                tag.className = "entity-tag";
                tag.innerHTML = `<span class="entity-emoji">${emoji}</span> ${escapeHtml(val)}`;
                elements.entitiesContainer.appendChild(tag);
            });
        }
    };

    addEntityTags(entities.dates, "Date", "📅");
    addEntityTags(entities.organizations, "Org", "🏢");
    addEntityTags(entities.persons, "Person", "👤");
    addEntityTags(entities.locations, "Location", "📍");

    if (hasEntities) {
        elements.cardEntities.classList.remove("hidden");
    } else {
        elements.cardEntities.classList.add("hidden");
    }
}

// Helpers
function getDaysUntil(dateStr) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(dateStr);
    target.setHours(0, 0, 0, 0);
    const diffTime = target - today;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays;
}

function escapeHtml(str) {
    if (!str) return "";
    return str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// Boot
document.addEventListener("DOMContentLoaded", init);
