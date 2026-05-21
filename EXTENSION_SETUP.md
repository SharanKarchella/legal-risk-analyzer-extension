# Chrome Extension Setup Guide

## What is this?

The `extension/` folder contains a Chrome extension (Manifest V3) that lets you scan any legal document on any webpage with one click. It talks to the Next.js server running locally to run the agentic AI analysis.

---

## Prerequisites

- Google Chrome (or Chromium-based browser: Brave, Edge, Arc)
- The Next.js server running on port 3001

---

## Step 1 — Start the Next.js server

The extension is not standalone — it calls your local server for AI analysis.

```bash
cd /Users/sharan/Projects/hackersquakProject/legal-risk-agent
npm run dev -- -p 3001
```

Keep this terminal open. The extension won't work without it.

---

## Step 2 — Open Chrome Extensions page

Open a new tab and go to:

```
chrome://extensions
```

---

## Step 3 — Enable Developer Mode

In the top-right corner of the Extensions page, toggle **Developer mode** ON.

```
┌─────────────────────────────────────┐
│  Extensions          Developer mode ●│
└─────────────────────────────────────┘
```

You will see three new buttons appear: Load unpacked, Pack extension, Update.

---

## Step 4 — Load the extension

1. Click **Load unpacked**
2. A file picker opens
3. Navigate to:
   ```
   /Users/sharan/Projects/hackersquakProject/legal-risk-agent/extension
   ```
4. Click **Select** (or **Open**)

The extension will now appear in your list with the name **Legal Risk Analyser**.

---

## Step 5 — Pin it to the toolbar (optional but recommended)

1. Click the **puzzle piece icon** (🧩) in the Chrome toolbar
2. Find **Legal Risk Analyser**
3. Click the **pin icon** next to it

The ⚖️ icon will now always be visible in your toolbar.

---

## How to use it

1. Navigate to any page that has legal text (terms of service, privacy policy, contracts)
2. Click the **⚖️** icon in your toolbar
3. Click **Scan this page**
4. Watch the agent work through clauses in real time
5. Once done, click **Highlight on page** to mark risky text yellow directly on the page

---

## How to reload after code changes

The extension is loaded from your local folder. If you edit any file inside `extension/`, you need to reload it:

1. Go to `chrome://extensions`
2. Find **Legal Risk Analyser**
3. Click the **refresh icon** (↺) on the extension card

---

## Troubleshooting

| Problem | Fix |
|---|---|
| "Cannot reach localhost:3001" | Start the server: `npm run dev -- -p 3001` |
| Extension not appearing | Make sure you selected the `extension/` folder, not the root project folder |
| "Not enough text found" | The page may use heavy JavaScript rendering — try selecting and copying the text manually and using the web app instead |
| Highlights not appearing | Some pages block DOM manipulation — the web app at `localhost:3001` always works |
| API key error | Check that `.env.local` has a valid `OPENAI_API_KEY` and restart the server |

---

## Folder structure recap

```
legal-risk-agent/
├── app/                    ← Next.js web app + API server
│   ├── api/analyse/        ← Agentic SSE endpoint (the brain)
│   └── page.tsx            ← Web UI (works without the extension)
├── extension/              ← Chrome extension (loaded into Chrome)
│   ├── manifest.json       ← Extension config (MV3)
│   ├── popup.html          ← What you see when you click the icon
│   ├── popup.js            ← Popup logic: calls API, renders results
│   ├── content.js          ← Injected into pages
│   ├── background.js       ← Service worker
│   └── styles.css          ← Popup styles
├── .env.local              ← Your OpenAI API key (never commit this)
└── EXTENSION_SETUP.md      ← This file
```

---

## Web app vs Extension

| | Web App (`localhost:3001`) | Extension |
|---|---|---|
| Paste text manually | ✅ | ❌ |
| Scan current page automatically | ❌ | ✅ |
| Highlight risks on page | ❌ | ✅ |
| Works without Chrome | ✅ | ❌ |
| Needs server running | ✅ | ✅ |
