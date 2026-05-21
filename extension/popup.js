const DEFAULT_API = "http://localhost:3001";

const $ = (id) => document.getElementById(id);

const sections = { idle: $("idle"), running: $("running"), result: $("result"), error: $("error-box") };
function show(name) { Object.keys(sections).forEach((k) => sections[k].classList.toggle("hidden", k !== name)); }

let lastFlags = [];

async function getApiUrl() {
  return new Promise((resolve) => {
    chrome.storage.local.get(["apiUrl"], (r) => resolve(r.apiUrl || DEFAULT_API));
  });
}

async function getPageText() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const results = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => {
      const clone = document.body.cloneNode(true);
      clone.querySelectorAll("script,style,nav,header,footer").forEach((el) => el.remove());
      return clone.innerText.replace(/\s+/g, " ").trim().slice(0, 40000);
    },
  });
  return results[0]?.result ?? "";
}

function addStep(html) {
  const el = document.createElement("div");
  el.className = "step";
  el.innerHTML = html;
  $("steps").appendChild(el);
  $("steps").scrollTop = $("steps").scrollHeight;
}

function renderResult(data) {
  const { score, summary, flags } = data;
  const isHigh = score >= 7, isMed = score >= 4;
  const colour = isHigh ? "high" : isMed ? "medium" : "low";
  const label = isHigh ? "High Risk" : isMed ? "Moderate Risk" : "Low Risk";
  const circ = 251.3;
  const offset = circ - (score / 10) * circ;

  $("score-num").textContent = score;
  $("score-num").className = `score-num score-${colour}`;
  $("score-label").textContent = label;
  $("score-label").className = `score-label score-${colour}`;
  $("summary-text").textContent = summary;

  const arc = $("score-arc");
  arc.style.strokeDashoffset = offset;
  arc.className = `arc-${colour}`;

  const high = flags.filter((f) => f.risk === "high").length;
  const med = flags.filter((f) => f.risk === "medium").length;
  const low = flags.filter((f) => f.risk === "low").length;
  $("badge-row").innerHTML = `
    <span class="count-badge count-high">${high} high</span>
    <span class="count-badge count-medium">${med} medium</span>
    <span class="count-badge count-low">${low} low</span>`;

  $("flags").innerHTML = flags.map((f) => `
    <div class="flag-card flag-${f.risk}">
      <div class="flag-badge badge-${f.risk}">
        <span style="width:6px;height:6px;border-radius:50%;background:currentColor;display:inline-block;"></span>
        ${f.risk.charAt(0).toUpperCase() + f.risk.slice(1)} Risk
      </div>
      <div class="flag-plain">${escHtml(f.plain)}</div>
      <div class="flag-clause">"${escHtml(f.clause)}"</div>
    </div>`).join("");
}

function escHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

async function runScan() {
  $("steps").innerHTML = "";
  lastFlags = [];
  show("running");

  let text;
  try {
    text = await getPageText();
  } catch {
    showError("Could not read page text. Try refreshing the page.");
    return;
  }

  if (!text || text.length < 50) {
    showError("Not enough text found on this page.");
    return;
  }

  const apiUrl = (await getApiUrl()).replace(/\/$/, "");
  const url = `${apiUrl}/api/analyse`;

  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ document: text }),
    });
  } catch {
    showError(`Cannot reach ${url}. Make sure the server is running on port 3001.`);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buf += decoder.decode(value, { stream: true });
    const parts = buf.split("\n\n");
    buf = parts.pop() ?? "";

    for (const part of parts) {
      const line = part.startsWith("data: ") ? part.slice(6) : part;
      if (!line.trim()) continue;

      let event;
      try { event = JSON.parse(line); } catch { continue; }

      if (event.type === "extract") {
        addStep(`<span class="step-check">✓</span><span>Found <strong>${event.count}</strong> clauses to assess</span>`);
      } else if (event.type === "assess") {
        const cls = event.risk ?? "low";
        addStep(`
          <span class="step-dot dot-${cls}"></span>
          <span><span class="step-badge badge-${cls}">${cls}</span>${escHtml(event.plain)}</span>`);
        lastFlags.push({ risk: event.risk, plain: event.plain, clause: event.clause });
      } else if (event.type === "complete") {
        renderResult(event.result);
        show("result");
        return;
      } else if (event.type === "error") {
        showError(event.message);
        return;
      }
    }
  }
}

function showError(msg) {
  $("error-msg").textContent = msg;
  show("error");
}

async function highlightOnPage() {
  const clauses = lastFlags.map((f) => f.clause);
  if (!clauses.length) return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: (clauses) => {
      document.querySelectorAll(".lra-highlight").forEach((el) => {
        const parent = el.parentNode;
        parent.replaceChild(document.createTextNode(el.textContent), el);
        parent.normalize();
      });

      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const nodesToMark = [];

      while (walker.nextNode()) {
        const node = walker.currentNode;
        const text = node.nodeValue;
        for (const clause of clauses) {
          const norm = clause.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const regex = new RegExp(norm.slice(0, 40), "i");
          if (regex.test(text)) {
            nodesToMark.push({ node, clause });
            break;
          }
        }
      }

      for (const { node, clause } of nodesToMark) {
        const norm = clause.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const regex = new RegExp(`(${norm.slice(0, 40)})`, "i");
        const parts = node.nodeValue.split(regex);
        if (parts.length < 2) continue;
        const frag = document.createDocumentFragment();
        parts.forEach((part, i) => {
          if (i % 2 === 1) {
            const mark = document.createElement("mark");
            mark.className = "lra-highlight";
            mark.style.cssText = "background:#fef08a;outline:2px solid #eab308;border-radius:2px;";
            mark.textContent = part;
            frag.appendChild(mark);
          } else {
            frag.appendChild(document.createTextNode(part));
          }
        });
        node.parentNode.replaceChild(frag, node);
      }

      const first = document.querySelector(".lra-highlight");
      if (first) first.scrollIntoView({ behavior: "smooth", block: "center" });
    },
    args: [clauses],
  });
  window.close();
}

$("scan-btn").addEventListener("click", runScan);
$("highlight-btn").addEventListener("click", highlightOnPage);
$("reset-btn").addEventListener("click", () => { lastFlags = []; show("idle"); });
$("retry-btn").addEventListener("click", () => show("idle"));

$("api-url").addEventListener("change", (e) => {
  chrome.storage.local.set({ apiUrl: e.target.value.trim() || DEFAULT_API });
});

chrome.storage.local.get(["apiUrl"], (r) => {
  if (r.apiUrl && r.apiUrl !== DEFAULT_API) $("api-url").value = r.apiUrl;
});
