/**
 * MailMind — Constants & Configuration
 */

// ── API Configuration ──────────────────────────────────────────────
export const API_BASE_URL = "http://localhost:8000/v1";

export const API_ENDPOINTS = {
    AUTH_GOOGLE: `${API_BASE_URL}/auth/google`,
    AUTH_ME: `${API_BASE_URL}/auth/me`,
    AUTH_REFRESH: `${API_BASE_URL}/auth/refresh`,
    AUTH_LOGOUT: `${API_BASE_URL}/auth/logout`,
    ANALYZE: `${API_BASE_URL}/analyze`,
    ANALYZE_BATCH: `${API_BASE_URL}/analyze/batch`,
    SEARCH: `${API_BASE_URL}/search`,
    ANALYTICS_SUMMARY: `${API_BASE_URL}/analytics/summary`,
    ANALYTICS_CATEGORIES: `${API_BASE_URL}/analytics/categories`,
    ANALYTICS_TIMELINE: `${API_BASE_URL}/analytics/timeline`,
    HEALTH: `${API_BASE_URL}/health`,
};

// ── Category Definitions ───────────────────────────────────────────
export const CATEGORIES = {
    ACTION_REQUIRED: "Action Required",
    DEADLINE_REMINDER: "Deadline & Reminder",
    MEETING_SCHEDULE: "Meeting & Schedule",
    OPPORTUNITY: "Opportunity",
    FINANCIAL: "Financial",
    ACCOUNT_SECURITY: "Account & Security",
    PERSONAL: "Personal Communication",
    UPDATES: "Updates & Notifications",
    MARKETING: "Marketing & Promotions",
    SPAM: "Spam / Suspicious",
};

export const SUBCATEGORIES = {
    "Action Required": ["Approval Request", "Feedback Request", "Response Needed", "Document Submission"],
    "Deadline & Reminder": ["Registration Deadline", "Assignment Deadline", "Payment Deadline", "Expiry Notice"],
    "Meeting & Schedule": ["Interview", "Meeting", "Webinar", "Appointment", "Event"],
    "Opportunity": ["Job Opportunity", "Internship", "Scholarship", "Freelance Project", "Partnership"],
    "Financial": ["Invoice", "Salary", "Refund", "Billing", "Purchase Confirmation"],
    "Account & Security": ["OTP", "Password Reset", "Login Alert", "Verification"],
    "Updates & Notifications": ["Shipping Update", "Order Status", "Service Update"],
    "Marketing & Promotions": ["Discount Offer", "Newsletter", "Product Launch"],
    "Spam / Suspicious": ["Scam", "Phishing", "Fraudulent Offer"],
};

// ── Category Colors ────────────────────────────────────────────────
export const CATEGORY_COLORS = {
    "Action Required":        { bg: "#FF6B6B20", text: "#FF6B6B", gradient: "linear-gradient(135deg, #FF6B6B, #EE5A24)" },
    "Deadline & Reminder":    { bg: "#FF9F4320", text: "#FF9F43", gradient: "linear-gradient(135deg, #FF9F43, #F97F51)" },
    "Meeting & Schedule":     { bg: "#54A0FF20", text: "#54A0FF", gradient: "linear-gradient(135deg, #54A0FF, #2E86DE)" },
    "Opportunity":            { bg: "#5F27CD20", text: "#A29BFE", gradient: "linear-gradient(135deg, #5F27CD, #6C5CE7)" },
    "Financial":              { bg: "#10AC8420", text: "#10AC84", gradient: "linear-gradient(135deg, #10AC84, #1DD1A1)" },
    "Account & Security":     { bg: "#EE5A2420", text: "#EE5A24", gradient: "linear-gradient(135deg, #EE5A24, #FF6348)" },
    "Personal Communication": { bg: "#A29BFE20", text: "#A29BFE", gradient: "linear-gradient(135deg, #A29BFE, #6C5CE7)" },
    "Updates & Notifications":{ bg: "#636E7220", text: "#B2BEC3", gradient: "linear-gradient(135deg, #636E72, #B2BEC3)" },
    "Marketing & Promotions": { bg: "#FD79A820", text: "#FD79A8", gradient: "linear-gradient(135deg, #FD79A8, #E84393)" },
    "Spam / Suspicious":      { bg: "#2D343620", text: "#636E72", gradient: "linear-gradient(135deg, #2D3436, #636E72)" },
};

// ── Priority Colors ────────────────────────────────────────────────
export const PRIORITY_COLORS = {
    High:   { bg: "#FF444420", text: "#FF4444", gradient: "linear-gradient(90deg, #FF4444, #FF6B35)", bar: "#FF4444" },
    Medium: { bg: "#FFB02020", text: "#FFB020", gradient: "linear-gradient(90deg, #FFB020, #FFD700)", bar: "#FFB020" },
    Low:    { bg: "#00C85320", text: "#00C853", gradient: "linear-gradient(90deg, #00C853, #00E5A0)", bar: "#00C853" },
};

// ── Extension State Keys ───────────────────────────────────────────
export const STORAGE_KEYS = {
    SESSION_TOKEN: "mailmind_session_token",
    USER_PROFILE: "mailmind_user_profile",
    PREFERENCES: "mailmind_preferences",
    ANALYSIS_CACHE: "mailmind_analysis_cache",
    THEME: "mailmind_theme",
};

// ── Misc ───────────────────────────────────────────────────────────
export const MAX_BODY_LENGTH = 5000;
export const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const ANALYSIS_DEBOUNCE_MS = 500;
