# Legal Risk Agent

An AI-powered legal document analyser that scans terms of service, privacy policies, and contracts for hidden risks — clause by clause, in real time.

Built as a Next.js web app with an optional Chrome extension. Uses OpenAI's tool-calling API as an agentic loop that streams results as it works, and persists scan history to a Neo4j graph database.

---

## What it does

Paste any legal document (or navigate to a page in Chrome) and the agent will:

1. Extract all potentially harmful clauses from the document
2. Assess each clause in parallel — rating it **high**, **medium**, or **low** risk with a plain-English explanation
3. Return an overall risk score (1–10) and a one-sentence summary
4. Save the result to Neo4j for later review in the history page

You can watch every step happen in real time as the agent streams its reasoning.

---

## Tech stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router) |
| Language | TypeScript |
| AI | OpenAI `gpt-4o-mini` with parallel tool calling |
| Database | Neo4j (graph database) |
| Styling | Tailwind CSS v4 |
| Extension | Chrome Manifest V3 |

---

## Project structure

```
legal-risk-agent/
├── app/
│   ├── page.tsx              ← Web UI — paste document, watch agent work
│   ├── history/page.tsx      ← Browse past scans stored in Neo4j
│   └── api/
│       ├── analyse/route.ts  ← Agentic SSE endpoint (the core brain)
│       └── history/route.ts  ← Fetch scan history from Neo4j
├── extension/
│   ├── manifest.json         ← Chrome extension config (MV3)
│   ├── popup.html            ← Extension popup UI
│   ├── popup.js              ← Popup logic: calls API, renders results
│   ├── content.js            ← Injected into pages for text extraction
│   ├── background.js         ← Service worker
│   └── styles.css            ← Popup styles
├── lib/
│   ├── neo4j.ts              ← Neo4j driver and query helper
│   └── db.ts                 ← Database save/fetch functions
├── .env.local                ← API keys (never commit this)
└── EXTENSION_SETUP.md        ← Step-by-step Chrome extension guide
```

---

## How the agent works

The API route (`app/api/analyse/route.ts`) runs an agentic loop using OpenAI's tool-calling feature. It completes in exactly **two LLM rounds**, regardless of how many clauses are in the document:

**Round 1** — The model calls `extract_clauses` (to identify all risky clauses) and `assess_clause_risk` (one call per clause) simultaneously in a single response, thanks to `parallel_tool_calls: true`.

**Round 2** — The model calls `submit_report` with the final risk score, summary, and all flags.

Results are streamed to the client via **Server-Sent Events (SSE)** so the UI updates in real time as each clause is assessed. After the report is submitted, the result is saved to Neo4j asynchronously (fire-and-forget, so it doesn't block the stream).

The three tools:

| Tool | Purpose |
|---|---|
| `extract_clauses` | Identifies all potentially harmful clauses with section names |
| `assess_clause_risk` | Rates one clause as high/medium/low with a plain-English explanation |
| `submit_report` | Produces the final score (1–10), summary, and structured flag list |

---

## Getting started

### Prerequisites

- Node.js 18+
- An OpenAI API key
- Neo4j (local or cloud) — required for scan history

### 1. Install dependencies

```bash
cd legal-risk-agent
npm install
```

### 2. Configure environment variables

Create `.env.local` in the project root:

```env
OPENAI_API_KEY=sk-...

NEO4J_URI=bolt://localhost:7687
NEO4J_USERNAME=neo4j
NEO4J_PASSWORD=your_password
```

If you don't have Neo4j running, the web app will still analyse documents — only the history page will show an error.

### 3. Start the development server

```bash
npm run dev
```

The app runs at `http://localhost:3000` by default.

To use the Chrome extension, start the server on port 3001:

```bash
npm run dev -- -p 3001
```

### 4. Use the web app

1. Open `http://localhost:3000`
2. Paste any legal document into the text area (or click **Load example** to try a sample)
3. Click **Run Agent**
4. Watch the agent assess each clause in real time
5. View the risk score, summary, and flagged clauses when done
6. Click **View history** to browse past scans

---

## Chrome extension

The `extension/` folder is a Chrome Manifest V3 extension that lets you scan any webpage's legal text with one click, without copy-pasting. See [EXTENSION_SETUP.md](EXTENSION_SETUP.md) for full installation instructions.

**Quick summary:**

1. Start the server on port 3001: `npm run dev -- -p 3001`
2. Go to `chrome://extensions`, enable **Developer mode**
3. Click **Load unpacked** and select the `extension/` folder
4. Navigate to any page with legal text, click the extension icon, click **Scan this page**
5. After scanning, click **Highlight on page** to mark risky clauses yellow directly in the browser

| Feature | Web App | Extension |
|---|---|---|
| Paste text manually | Yes | No |
| Scan current page automatically | No | Yes |
| Highlight risks on page | No | Yes |
| Works without Chrome | Yes | No |

---

## Environment variables reference

| Variable | Required | Description |
|---|---|---|
| `OPENAI_API_KEY` | Yes | OpenAI API key — used to call `gpt-4o-mini` |
| `NEO4J_URI` | For history | Neo4j connection URI, e.g. `bolt://localhost:7687` |
| `NEO4J_USERNAME` | For history | Neo4j username |
| `NEO4J_PASSWORD` | For history | Neo4j password |

---

## Scripts

```bash
npm run dev      # Start development server (hot reload)
npm run build    # Build for production
npm run start    # Start production server
npm run lint     # Run ESLint
```
