/**
 * MailMind — Dashboard Logic
 */

import { authManager } from "../utils/auth.js";
import { apiClient } from "../utils/api-client.js";
import { CATEGORIES, CATEGORY_COLORS } from "../utils/constants.js";

// DOM Elements
const elements = {
    userAvatar: document.getElementById("user-avatar"),
    userName: document.getElementById("user-name"),
    userEmail: document.getElementById("user-email"),
    btnSync: document.getElementById("btn-sync"),
    pageTitle: document.getElementById("page-title"),
    
    // Stats
    statTotal: document.getElementById("stat-total"),
    statHighPriority: document.getElementById("stat-high-priority"),
    statPendingActions: document.getElementById("stat-pending-actions"),
    statDeadlines: document.getElementById("stat-deadlines"),
    
    // Containers
    volumeChart: document.getElementById("volume-chart"),
    categoryDistribution: document.getElementById("category-distribution"),
    urgentActionsList: document.getElementById("urgent-actions-list"),
    upcomingDeadlinesList: document.getElementById("upcoming-deadlines-list"),
    
    actionsTableBody: document.getElementById("actions-table-body"),
    deadlinesTableBody: document.getElementById("deadlines-table-body"),
    categoriesTabs: document.getElementById("categories-tabs"),
    categoriesTableBody: document.getElementById("categories-table-body"),
};

// State
let allEmails = [];
let allActions = [];
let allDeadlines = [];
let selectedCategory = null;

// Initialize
async function init() {
    setupTabNavigation();
    await loadUserProfile();
    await loadDashboardData();

    elements.btnSync.addEventListener("click", async () => {
        elements.btnSync.innerHTML = `
            <svg class="btn-icon spin" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.21 8H18"/></svg>
            Syncing...
        `;
        // Trigger background sync, then load data
        try {
            await new Promise((resolve) => {
                chrome.runtime.sendMessage({ type: "MAILMIND_TRIGGER_SYNC" }, (res) => {
                    resolve();
                });
            });
        } catch(e) {}
        await loadDashboardData();
        setTimeout(() => {
            elements.btnSync.innerHTML = `
                <svg class="btn-icon" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.21 8H18"/></svg>
                Sync Data
            `;
        }, 800);
    });
}

// Tab Navigation
function setupTabNavigation() {
    const navItems = document.querySelectorAll(".nav-item");
    const tabPanes = document.querySelectorAll(".tab-pane");

    navItems.forEach(item => {
        item.addEventListener("click", (e) => {
            e.preventDefault();
            const tabId = item.getAttribute("data-tab");

            // Update nav links
            navItems.forEach(nav => nav.classList.remove("active"));
            item.classList.add("active");

            // Update tab panes
            tabPanes.forEach(pane => pane.classList.remove("active"));
            document.getElementById(`tab-${tabId}`).classList.add("active");

            // Update title
            const titles = {
                overview: "Dashboard Overview",
                categories: "Email Categories",
                actions: "Action Center",
                deadlines: "Deadlines Tracking",
            };
            elements.pageTitle.textContent = titles[tabId] || "Dashboard";
        });
    });

    // Handle Quick Links (View All links)
    document.querySelectorAll(".view-all-link").forEach(link => {
        link.addEventListener("click", (e) => {
            e.preventDefault();
            const tabId = link.getAttribute("data-tab-go");
            const navItem = document.querySelector(`.nav-item[data-tab="${tabId}"]`);
            if (navItem) navItem.click();
        });
    });
}

// Profile Loader
async function loadUserProfile() {
    try {
        const user = await authManager.getUserProfile();
        if (user) {
            elements.userAvatar.src = user.picture_url || "https://lh3.googleusercontent.com/a/default-user=s80-c";
            elements.userName.textContent = user.name || "MailMind User";
            elements.userEmail.textContent = user.email || "user@email.com";
        }
    } catch (err) {
        console.error("Failed to load user profile:", err);
    }
}

// Data Loader
async function loadDashboardData() {
    try {
        // Try fetching from localStorage cache first to ensure offline capability
        const cacheData = await chrome.storage.local.get("mailmind_analysis_cache");
        const cache = cacheData.mailmind_analysis_cache || {};
        
        allEmails = Object.values(cache).map(item => item.data);

        // Calculate Action Items and Deadlines
        allActions = [];
        allDeadlines = [];

        for (const email of allEmails) {
            const msgId = email.gmail_message_id;
            
            // Extract Action Items
            if (email.action_items && email.action_items.length > 0) {
                const storedCheckedKey = `checked_actions_${msgId}`;
                const checkedData = await chrome.storage.local.get(storedCheckedKey);
                const checkedIndexes = checkedData[storedCheckedKey] || [];

                email.action_items.forEach((text, index) => {
                    allActions.push({
                        text,
                        index,
                        gmail_message_id: msgId,
                        subject: email.subject || "No Subject",
                        sender_name: email.sender_name || "Unknown",
                        priority_level: email.priority_level || "Medium",
                        completed: checkedIndexes.includes(index),
                    });
                });
            }

            // Extract Deadlines
            if (email.deadline && email.deadline.date) {
                allDeadlines.push({
                    date: email.deadline.date,
                    text: email.deadline.text || email.deadline.date,
                    gmail_message_id: msgId,
                    subject: email.subject || "No Subject",
                    sender_name: email.sender_name || "Unknown",
                });
            }
        }

        // Render everything
        renderStats();
        renderCharts();
        renderActions();
        renderDeadlines();
        renderCategories();
    } catch (err) {
        console.error("Dashboard render failed:", err);
    }
}

// Render Core Stat Cards
function renderStats() {
    const total = allEmails.length;
    const high = allEmails.filter(e => e.priority_level === "High").length;
    const pending = allActions.filter(a => !a.completed).length;
    const activeDeadlines = allDeadlines.filter(d => getDaysUntil(d.date) >= 0).length;

    elements.statTotal.textContent = total;
    elements.statHighPriority.textContent = high;
    elements.statPendingActions.textContent = pending;
    elements.statDeadlines.textContent = activeDeadlines;
}

// Render Charts
function renderCharts() {
    // 1. Render Category Distribution
    elements.categoryDistribution.innerHTML = "";
    
    // Aggregate by category
    const catCounts = {};
    Object.values(CATEGORIES).forEach(cat => {
        catCounts[cat] = 0;
    });

    allEmails.forEach(email => {
        const cat = email.category || "Updates & Notifications";
        catCounts[cat] = (catCounts[cat] || 0) + 1;
    });

    // Sort categories by frequency
    const sortedCats = Object.entries(catCounts)
        .sort((a, b) => b[1] - a[1])
        .filter(entry => entry[1] > 0 || allEmails.length === 0);

    const maxCount = Math.max(...Object.values(catCounts), 1);

    if (allEmails.length === 0) {
        elements.categoryDistribution.innerHTML = '<div class="list-empty">No categories analyzed yet</div>';
    } else {
        sortedCats.forEach(([cat, count]) => {
            const percentage = Math.round((count / allEmails.length) * 100);
            const style = CATEGORY_COLORS[cat] || { text: "#7C8CF8", bg: "#7C8CF820" };
            
            const row = document.createElement("div");
            row.className = "category-row";
            row.innerHTML = `
                <div class="category-row-meta">
                    <span style="color: ${style.text}">${cat}</span>
                    <span>${count} (${percentage}%)</span>
                </div>
                <div class="category-progress-bg">
                    <div class="category-progress-fill" style="width: ${(count / maxCount) * 100}%; background: ${style.text}"></div>
                </div>
            `;
            elements.categoryDistribution.appendChild(row);
        });
    }

    // 2. Render Email Volume Chart (Last 30 days)
    elements.volumeChart.innerHTML = "";

    // Generate last 7 days of dates for a clean visual bar representation
    const days = [];
    for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        days.push(d.toISOString().split("T")[0]);
    }

    // Populate data bucket for each day
    const dayData = {};
    days.forEach(day => {
        dayData[day] = { High: 0, Medium: 0, Low: 0, total: 0 };
    });

    allEmails.forEach(email => {
        // Fallback to today if date isn't valid or present
        let dateKey = new Date().toISOString().split("T")[0];
        if (email.analyzed_at) {
            dateKey = email.analyzed_at.split("T")[0];
        } else if (email.email_date) {
            dateKey = email.email_date.split("T")[0];
        }

        if (dayData[dateKey]) {
            const prio = email.priority_level || "Medium";
            dayData[dateKey][prio]++;
            dayData[dateKey].total++;
        }
    });

    const maxDayTotal = Math.max(...Object.values(dayData).map(d => d.total), 4);

    days.forEach(day => {
        const data = dayData[day];
        const displayDate = new Date(day).toLocaleDateString("en-US", { month: "short", day: "numeric" });
        
        const barWrap = document.createElement("div");
        barWrap.className = "volume-bar-wrap";

        // Stacked segments
        const highPercent = (data.High / maxDayTotal) * 100;
        const medPercent = (data.Medium / maxDayTotal) * 100;
        const lowPercent = (data.Low / maxDayTotal) * 100;
        const totalPercent = (data.total / maxDayTotal) * 100;

        barWrap.innerHTML = `
            <div class="volume-tooltip">
                <strong>${displayDate}</strong><br/>
                🔴 High: ${data.High}<br/>
                🟡 Medium: ${data.Medium}<br/>
                🟢 Low: ${data.Low}
            </div>
            <div class="volume-bar-stack" style="height: ${totalPercent}%">
                <div class="volume-segment high" style="height: ${data.total ? (data.High / data.total) * 100 : 0}%"></div>
                <div class="volume-segment medium" style="height: ${data.total ? (data.Medium / data.total) * 100 : 0}%"></div>
                <div class="volume-segment low" style="height: ${data.total ? (data.Low / data.total) * 100 : 0}%"></div>
            </div>
            <div class="volume-date-label">${displayDate.split(" ")[1]}</div>
        `;
        elements.volumeChart.appendChild(barWrap);
    });
}

// Render Actions tab & lists
function renderActions() {
    // 1. Top Urgent Actions (Overview list)
    elements.urgentActionsList.innerHTML = "";
    const pendingActions = allActions.filter(a => !a.completed);

    // Sort by priority (High first)
    pendingActions.sort((a, b) => {
        const order = { High: 3, Medium: 2, Low: 1 };
        return order[b.priority_level] - order[a.priority_level];
    });

    const urgentSubset = pendingActions.slice(0, 4);

    if (urgentSubset.length === 0) {
        elements.urgentActionsList.innerHTML = '<div class="list-empty">No pending action items!</div>';
    } else {
        urgentSubset.forEach(action => {
            const el = document.createElement("div");
            el.className = "dashboard-action-item";
            el.innerHTML = `
                <div class="checkbox" data-msg="${action.gmail_message_id}" data-idx="${action.index}"></div>
                <div class="text-wrap" style="cursor: pointer;" title="Click to open email">
                    <div class="text">${escapeHtml(action.text)}</div>
                    <div class="meta">${escapeHtml(action.sender_name)} • ${escapeHtml(action.subject)}</div>
                </div>
            `;

            // Checkbox event
            const checkbox = el.querySelector(".checkbox");
            checkbox.addEventListener("click", (e) => {
                e.stopPropagation();
                toggleActionState(action.gmail_message_id, action.index, checkbox, el.querySelector(".text"));
            });

            // Open Email event
            el.querySelector(".text-wrap").addEventListener("click", () => {
                const emailObj = allEmails.find(e => e.gmail_message_id === action.gmail_message_id);
                chrome.runtime.sendMessage({
                    type: "MAILMIND_OPEN_EMAIL",
                    data: emailObj || { message_id: action.gmail_message_id, provider: "GMAIL" }
                }).catch(() => {});
            });

            elements.urgentActionsList.appendChild(el);
        });
    }

    // 2. Action Center Table
    elements.actionsTableBody.innerHTML = "";
    if (allActions.length === 0) {
        elements.actionsTableBody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: var(--text-muted)">No action items found</td></tr>';
    } else {
        allActions.forEach(action => {
            const row = document.createElement("tr");
            row.innerHTML = `
                <td>
                    <div class="checkbox ${action.completed ? "checked" : ""}" data-msg="${action.gmail_message_id}" data-idx="${action.index}"></div>
                </td>
                <td>
                    <span class="text ${action.completed ? "completed" : ""}">${escapeHtml(action.text)}</span>
                </td>
                <td class="clickable-email-link" style="max-width: 250px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; color: var(--text-accent); text-decoration: underline;" title="Click to open email">
                    ${escapeHtml(action.subject)}
                </td>
                <td>${escapeHtml(action.sender_name)}</td>
                <td>
                    <span class="prio-badge ${action.priority_level.toLowerCase()}">${action.priority_level}</span>
                </td>
            `;

            const checkbox = row.querySelector(".checkbox");
            checkbox.addEventListener("click", () => {
                toggleActionState(action.gmail_message_id, action.index, checkbox, row.querySelector(".text"));
            });

            row.querySelector(".clickable-email-link").addEventListener("click", () => {
                const emailObj = allEmails.find(e => e.gmail_message_id === action.gmail_message_id);
                chrome.runtime.sendMessage({
                    type: "MAILMIND_OPEN_EMAIL",
                    data: emailObj || { message_id: action.gmail_message_id, provider: "GMAIL" }
                }).catch(() => {});
            });

            elements.actionsTableBody.appendChild(row);
        });
    }
}

// Toggle Action complete state in dashboard
async function toggleActionState(msgId, index, checkboxEl, textEl) {
    checkboxEl.classList.toggle("checked");
    textEl.classList.toggle("completed");

    const isChecked = checkboxEl.classList.contains("checked");
    const storedCheckedKey = `checked_actions_${msgId}`;

    let currentChecked = (await chrome.storage.local.get(storedCheckedKey))[storedCheckedKey] || [];
    
    if (isChecked) {
        if (!currentChecked.includes(index)) {
            currentChecked.push(index);
        }
    } else {
        currentChecked = currentChecked.filter(idx => idx !== index);
    }

    await chrome.storage.local.set({ [storedCheckedKey]: currentChecked });
    
    // Refresh overview values after minor delay
    setTimeout(async () => {
        await loadDashboardData();
    }, 200);
}

// Render Deadlines tab & lists
function renderDeadlines() {
    // 1. Upcoming Deadlines (Overview list)
    elements.upcomingDeadlinesList.innerHTML = "";

    // Sort by date (closest first)
    const upcomingDeadlines = allDeadlines.filter(d => getDaysUntil(d.date) >= 0);
    upcomingDeadlines.sort((a, b) => new Date(a.date) - new Date(b.date));

    const deadlineSubset = upcomingDeadlines.slice(0, 4);

    if (deadlineSubset.length === 0) {
        elements.upcomingDeadlinesList.innerHTML = '<div class="list-empty">No upcoming deadlines!</div>';
    } else {
        deadlineSubset.forEach(dl => {
            const daysLeft = getDaysUntil(dl.date);
            let countdownText = "";
            let colorClass = "";

            if (daysLeft === 0) {
                countdownText = "Today";
                colorClass = "text-red";
            } else if (daysLeft === 1) {
                countdownText = "Tomorrow";
                colorClass = "text-red";
            } else if (daysLeft <= 3) {
                countdownText = `${daysLeft} days left`;
                colorClass = "text-red";
            } else if (daysLeft <= 7) {
                countdownText = `${daysLeft} days left`;
                colorClass = "text-yellow";
            } else {
                countdownText = `${daysLeft} days left`;
                colorClass = "text-purple";
            }

            const displayDate = new Date(dl.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

            const el = document.createElement("div");
            el.className = "dashboard-deadline-item";
            el.style.cursor = "pointer";
            el.title = "Click to open email";
            el.innerHTML = `
                <div class="left">
                    <span class="subject">${escapeHtml(dl.subject)}</span>
                    <span class="sender">${escapeHtml(dl.sender_name)}</span>
                </div>
                <div class="right">
                    <span class="date">${displayDate}</span>
                    <span class="countdown ${colorClass}">${countdownText}</span>
                </div>
            `;

            el.addEventListener("click", () => {
                const emailObj = allEmails.find(e => e.gmail_message_id === dl.gmail_message_id);
                chrome.runtime.sendMessage({
                    type: "MAILMIND_OPEN_EMAIL",
                    data: emailObj || { message_id: dl.gmail_message_id, provider: "GMAIL" }
                }).catch(() => {});
            });

            elements.upcomingDeadlinesList.appendChild(el);
        });
    }

    // 2. Deadlines Table
    elements.deadlinesTableBody.innerHTML = "";
    if (allDeadlines.length === 0) {
        elements.deadlinesTableBody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: var(--text-muted)">No deadlines tracked yet</td></tr>';
    } else {
        // Sort all by date (closest first)
        allDeadlines.sort((a, b) => new Date(a.date) - new Date(b.date));

        allDeadlines.forEach(dl => {
            const daysLeft = getDaysUntil(dl.date);
            let statusText = "";
            let colorClass = "";

            if (daysLeft < 0) {
                statusText = "Overdue";
                colorClass = "prio-badge high";
            } else if (daysLeft === 0) {
                statusText = "Due Today";
                colorClass = "prio-badge high";
            } else if (daysLeft <= 3) {
                statusText = "Urgent";
                colorClass = "prio-badge high";
            } else if (daysLeft <= 7) {
                statusText = "Soon";
                colorClass = "prio-badge medium";
            } else {
                statusText = "Comfortable";
                colorClass = "prio-badge low";
            }

            const displayDate = new Date(dl.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

            const row = document.createElement("tr");
            row.innerHTML = `
                <td style="font-weight: 700;">${displayDate}</td>
                <td>${escapeHtml(dl.text)}</td>
                <td class="clickable-email-link" style="max-width: 250px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; color: var(--text-accent); text-decoration: underline;" title="Click to open email">
                    ${escapeHtml(dl.subject)}
                </td>
                <td>${escapeHtml(dl.sender_name)}</td>
                <td>
                    <span class="${colorClass}">${statusText}</span>
                </td>
            `;

            row.querySelector(".clickable-email-link").addEventListener("click", () => {
                const emailObj = allEmails.find(e => e.gmail_message_id === dl.gmail_message_id);
                chrome.runtime.sendMessage({
                    type: "MAILMIND_OPEN_EMAIL",
                    data: emailObj || { message_id: dl.gmail_message_id, provider: "GMAIL" }
                }).catch(() => {});
            });

            elements.deadlinesTableBody.appendChild(row);
        });
    }
}

// Render Categories Tab
function renderCategories() {
    if (!elements.categoriesTabs || !elements.categoriesTableBody) return;

    // 1. Group emails by category
    const catGroups = {};
    allEmails.forEach(email => {
        const cat = email.category || "Updates & Notifications";
        if (!catGroups[cat]) catGroups[cat] = [];
        catGroups[cat].push(email);
    });

    // Determine all active/possible categories
    const activeCategories = Object.keys(catGroups);
    if (activeCategories.length === 0) {
        elements.categoriesTabs.innerHTML = '<div style="color: var(--text-muted); font-size:12px;">No categories yet</div>';
        elements.categoriesTableBody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: var(--text-muted)">No emails found</td></tr>';
        return;
    }

    // Sort categories alphabetically
    activeCategories.sort();

    // If selectedCategory is not in activeCategories, pick the first one
    if (!selectedCategory || !activeCategories.includes(selectedCategory)) {
        selectedCategory = activeCategories[0];
    }

    // 2. Render sidebar tabs
    elements.categoriesTabs.innerHTML = "";
    activeCategories.forEach(cat => {
        const count = catGroups[cat].length;
        const tabBtn = document.createElement("button");
        tabBtn.className = `filter-tab ${cat === selectedCategory ? "active" : ""}`;
        tabBtn.style.cssText = `
            background: none;
            border: none;
            color: ${cat === selectedCategory ? "var(--text-accent)" : "var(--text-secondary)"};
            font-size: 13px;
            font-weight: 600;
            padding: 8px 12px;
            text-align: left;
            border-radius: var(--radius-sm);
            cursor: pointer;
            width: 100%;
            display: flex;
            justify-content: space-between;
            align-items: center;
            background-color: ${cat === selectedCategory ? "var(--bg-card)" : "transparent"};
            transition: all 0.2s;
        `;
        tabBtn.innerHTML = `
            <span>${cat}</span>
            <span style="font-size:11px; opacity:0.8; padding: 1px 6px; border-radius:10px; background-color: var(--bg-elevated);">${count}</span>
        `;
        tabBtn.addEventListener("click", () => {
            selectedCategory = cat;
            renderCategories();
        });
        elements.categoriesTabs.appendChild(tabBtn);
    });

    // 3. Render table body for selectedCategory
    elements.categoriesTableBody.innerHTML = "";
    const emailsInCat = catGroups[selectedCategory] || [];
    
    // Sort by priority score descending
    emailsInCat.sort((a, b) => (b.priority_score || 0) - (a.priority_score || 0));

    if (emailsInCat.length === 0) {
        elements.categoriesTableBody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: var(--text-muted)">No emails in this category</td></tr>';
    } else {
        emailsInCat.forEach(email => {
            const row = document.createElement("tr");
            
            // Truncate subject
            const subject = (email.subject || "No Subject").substring(0, 60) + (email.subject && email.subject.length > 60 ? "..." : "");
            const providerName = (email.provider || "GMAIL").toUpperCase();
            
            row.innerHTML = `
                <td style="font-weight: 500;" title="${escapeHtml(email.subject)}">${escapeHtml(subject)}</td>
                <td>${escapeHtml(email.sender_name || email.sender_email)}</td>
                <td>
                    <span class="prio-badge ${(email.priority_level || "Medium").toLowerCase()}">${email.priority_level || "Medium"} (${email.priority_score}%)</span>
                </td>
                <td style="font-size:11px; font-weight:700; opacity:0.8;">${providerName}</td>
                <td>
                    <button class="btn btn-secondary btn-open-email-dashboard" style="padding: 4px 8px; font-size:11px;">Open Email →</button>
                </td>
            `;

            row.querySelector(".btn-open-email-dashboard").addEventListener("click", () => {
                chrome.runtime.sendMessage({
                    type: "MAILMIND_OPEN_EMAIL",
                    data: email
                }).catch(() => {});
            });

            elements.categoriesTableBody.appendChild(row);
        });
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
