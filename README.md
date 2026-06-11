# MailMind — AI-Powered Gmail Intelligence Chrome Extension

MailMind is a premium Chrome Extension that integrates directly into Gmail to analyze incoming emails in real-time. It automatically classifies category tags, prioritizes importance, parses deadline countdowns, extracts action checklists, and uses explainable AI to answer **why** an email matters.

---

## Key Features

1. **AI-Powered Categorization:** Automatic sorting into 10 key categories (Action Required, Meeting, Opportunity, Financial, etc.) using fine-tuned DeBERTa-v3.
2. **Composite Priority Score:** Dynamic scoring (0-100) calculated from deadline proximity, urgency, and email action requirements.
3. **Automated Checklists:** Interactive to-do checklists extracted from the email body using Flan-T5.
4. **Deadline Extraction:** Detects deadlines in real-time, displays calendar dates, and updates countdown days left.
5. **Semantic Search:** Fast vector search across historical emails using BGE embeddings and isolated user FAISS indexes.
6. **Analytics Dashboard:** Visual donut charts, email volume heatmaps, and summaries to manage your daily email inbox productivity.

---

## Folder Structure

```
MailMind/
├── extension/              # Chrome Extension (Frontend)
│   ├── manifest.json       # Extension configuration
│   ├── background/         # Service worker background scripts
│   ├── content/            # Gmail DOM extractor content script
│   ├── sidepanel/          # Beautiful glassmorphic side panel UI
│   ├── popup/              # Basic open-sidepanel fallback screen
│   ├── dashboard/          # Analytics dashboard page (opens in new tab)
│   └── utils/              # API and authentication managers
│
└── backend/                # FastAPI Backend
    ├── main.py             # Server entry point
    ├── Dockerfile          # Container config
    ├── requirements.txt    # Python requirements
    └── app/                # Application modules (AI, routers, services, utils)
```

---

## Quick Start (Local Development)

### 1. Backend Server Setup

Prerequisites: Python 3.10+ installed.

1. Navigate to the backend folder:
   ```bash
   cd backend
   ```
2. Create and activate a virtual environment:
   ```bash
   python -m venv venv
   .\venv\Scripts\activate
   ```
3. Install required libraries:
   ```bash
   pip install -r requirements.txt
   ```
4. Start the FastAPI server:
   ```bash
   python main.py
   ```
   The API will be available at `http://localhost:8000/v1` with automatic interactive docs at `http://localhost:8000/docs`.

### 2. Chrome Extension Setup

1. Open Google Chrome and navigate to `chrome://extensions/`.
2. Enable **Developer mode** (toggle in the top-right corner).
3. Click **Load unpacked** in the top-left corner.
4. Select the `extension` folder from the `MailMind` workspace.
5. MailMind is now active! Open Gmail (`https://mail.google.com/`), select any email, and click the MailMind extension icon in the toolbar to open the AI side panel.

---

## Using Docker (Alternative)

To build and run the complete backend (including PostgreSQL database) in containers:
```bash
docker-compose up --build
```
This runs:
- **FastAPI API Server** on `http://localhost:8000`
- **PostgreSQL Database** on port `5432`

---

## AI Models Used
- **Spam Detector:** `dima806/email-spam-detection-roberta`
- **Classifier:** `microsoft/deberta-v3-base`
- **NER Extractor:** `dslim/bert-base-NER`
- **Summarizer:** `facebook/bart-large-cnn`
- **Action Extractor:** `google/flan-t5-base`
- **Explainer:** `microsoft/Phi-3-mini-4k-instruct`
- **Vector Embeddings:** `BAAI/bge-small-en-v1.5`
- **Reranker:** `BAAI/bge-reranker-base`

*Note: For local resource conservation, models are configured with lazy loading and high-performance heuristic fallbacks when resources are constrained.*
