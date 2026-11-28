const workspace = document.getElementById("workspace");
const editorPanel = document.getElementById("editor-panel");
const resizer = document.getElementById("workspace-resizer");
const previewFrame = document.getElementById("preview-frame");
const previewStage = document.getElementById("preview-stage");
const editorContainer = document.getElementById("editor-container");
const tabButtons = document.querySelectorAll(".tab-btn");
const viewportButtons = document.querySelectorAll(".viewport-btn");

const runBtn = document.getElementById("run-btn");
const shareBtn = document.getElementById("share-btn");
const downloadBtn = document.getElementById("download-btn");
const resetBtn = document.getElementById("reset-btn");
const helpBtn = document.getElementById("help-btn");
const statusBadge = document.getElementById("status-badge");

const urlWarning = document.getElementById("url-warning");
const urlWarningText = document.getElementById("url-warning-text");
const dismissWarningBtn = document.getElementById("dismiss-warning-btn");

const consoleOutput = document.getElementById("console-output");
const consoleCount = document.getElementById("console-count");
const clearConsoleBtn = document.getElementById("clear-console-btn");

const welcomeModal = document.getElementById("welcome-modal");
const closeModalX = document.getElementById("close-modal-x");
const startCodingBtn = document.getElementById("start-coding-btn");

const STORAGE_KEY = "neonforge_monaco_v2";
const GUIDE_SEEN_KEY = "neonforge_guide_seen_v1";
const DEBOUNCE_MS = 500;
const MAX_SAFE_URL_LENGTH = 2048;
const MONACO_VS_PATH = "https://cdn.jsdelivr.net/npm/monaco-editor@0.58.0/min/vs";

// Simple, colorful starter example
const DEFAULT_CODE = {
    html: `<div class="rainbow-card">
  <span class="badge">LIVE PLAYGROUND</span>
  <h1>Color Pulse</h1>
  <p>Tap the button to shift neon palettes and inspect output in the console below.</p>
  <button id="palette-btn">Shift Colors</button>
</div>`,
    css: `body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #120458, #000000 55%, #2b0938);
  font-family: system-ui, sans-serif;
  color: #ffffff;
  padding: 16px;
  box-sizing: border-box;
}

.rainbow-card {
  text-align: center;
  padding: 2rem;
  width: 100%;
  max-width: 340px;
  border-radius: 18px;
  background: rgba(18, 22, 41, 0.88);
  border: 2px solid #00f5d4;
  box-shadow:
    0 0 25px rgba(0, 245, 212, 0.35),
    0 0 50px rgba(255, 42, 133, 0.25);
  transition: border-color 0.3s ease, box-shadow 0.3s ease;
}

.badge {
  display: inline-block;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 1px;
  background: linear-gradient(90deg, #ff2a85, #fee440, #00f5d4);
  color: #07080f;
}

h1 {
  margin: 0.8rem 0 0.4rem;
  font-size: 2rem;
  background: linear-gradient(90deg, #00f5d4, #9b5de5, #ff2a85);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
}

p {
  color: #cbd5ff;
  font-size: 0.92rem;
  line-height: 1.5;
}

button {
  margin-top: 1.2rem;
  padding: 11px 22px;
  border: none;
  border-radius: 10px;
  font-weight: 800;
  font-size: 0.95rem;
  color: #07080f;
  background: linear-gradient(90deg, #00f5d4, #fee440);
  cursor: pointer;
  box-shadow: 0 0 18px rgba(0, 245, 212, 0.5);
  transition: transform 0.15s ease;
}

button:active {
  transform: scale(0.96);
}`,
    javascript: `const card = document.querySelector(".rainbow-card");
const btn = document.getElementById("palette-btn");

const palettes = [
  { name: "Cyber Cyan", border: "#00f5d4", btnBg: "linear-gradient(90deg, #00f5d4, #fee440)" },
  { name: "Laser Pink", border: "#ff2a85", btnBg: "linear-gradient(90deg, #ff2a85, #9b5de5)" },
  { name: "Solar Gold", border: "#fee440", btnBg: "linear-gradient(90deg, #fee440, #ff2a85)" }
];

let index = 0;
console.log("Starter loaded! Active theme:", palettes[index].name);

btn.addEventListener("click", () => {
  index = (index + 1) % palettes.length;
  const theme = palettes[index];

  card.style.borderColor = theme.border;
  card.style.boxShadow = \`0 0 30px \${theme.border}66\`;
  btn.style.background = theme.btnBg;

  console.log("Switched palette ->", theme.name);
});`
};

// Configure cross-origin Web Workers for Monaco CDN
window.MonacoEnvironment = {
    getWorkerUrl: function () {
        const workerProxy = `
      self.MonacoEnvironment = { baseUrl: "${MONACO_VS_PATH}/" };
      importScripts("${MONACO_VS_PATH}/base/worker/workerMain.js");
    `;
        return `data:text/javascript;charset=utf-8,${encodeURIComponent(workerProxy)}`;
    }
};

let editor = null;
let models = {};
let debounceTimer = null;
let shareResetTimer = null;
let logTotal = 0;

// --- Draggable Split Divider ---

let isResizing = false;

function setEditorWidth(clientX) {
    const rect = workspace.getBoundingClientRect();
    const styles = window.getComputedStyle(workspace);
    const padLeft = parseFloat(styles.paddingLeft) || 0;
    const padRight = parseFloat(styles.paddingRight) || 0;
    const resizerWidth = resizer.offsetWidth || 14;

    const availableWidth = rect.width - padLeft - padRight - resizerWidth;
    const minPanelWidth = 260;
    const maxEditorWidth = Math.max(minPanelWidth, availableWidth - minPanelWidth);

    const rawWidth = clientX - rect.left - padLeft;
    const clampedWidth = Math.min(Math.max(rawWidth, minPanelWidth), maxEditorWidth);
    const percent = (clampedWidth / (availableWidth + resizerWidth)) * 100;

    editorPanel.style.width = `${percent}%`;
    if (editor) {
        requestAnimationFrame(() => editor.layout());
    }
}

resizer.addEventListener("pointerdown", (e) => {
    if (window.innerWidth <= 860) return;
    isResizing = true;
    document.body.classList.add("is-resizing");
    resizer.setPointerCapture(e.pointerId);
});

resizer.addEventListener("pointermove", (e) => {
    if (!isResizing) return;
    setEditorWidth(e.clientX);
});

function stopResizing(e) {
    if (!isResizing) return;
    isResizing = false;
    document.body.classList.remove("is-resizing");
    if (e && resizer.hasPointerCapture(e.pointerId)) {
        resizer.releasePointerCapture(e.pointerId);
    }
    if (editor) editor.layout();
}

resizer.addEventListener("pointerup", stopResizing);
resizer.addEventListener("pointercancel", stopResizing);

// Keyboard accessibility for divider (Left / Right arrows)
resizer.addEventListener("keydown", (e) => {
    if (window.innerWidth <= 860) return;
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;

    e.preventDefault();
    const currentRightEdge = editorPanel.getBoundingClientRect().right;
    const delta = e.key === "ArrowLeft" ? -24 : 24;
    setEditorWidth(currentRightEdge + delta);
});

// --- Preview Viewport Switcher (Desktop / Tablet / Mobile) ---

viewportButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
        const mode = btn.dataset.viewport;
        previewStage.dataset.viewport = mode;

        viewportButtons.forEach((b) => {
            const active = b === btn;
            b.classList.toggle("active", active);
            b.setAttribute("aria-pressed", String(active));
        });
    });
});

// --- Console Panel Helpers ---

function clearConsole() {
    logTotal = 0;
    consoleCount.textContent = "0";
    consoleOutput.innerHTML = '<div class="console-empty">Console output and errors will appear here...</div>';
}

function appendConsoleLine(level, message) {
    if (logTotal === 0) {
        consoleOutput.innerHTML = "";
    }
    logTotal++;
    consoleCount.textContent = String(logTotal);

    const row = document.createElement("div");
    row.className = `console-line ${level}`;

    const tag = document.createElement("span");
    tag.className = "console-tag";
    tag.textContent = level;

    const text = document.createElement("span");
    text.textContent = message;

    row.appendChild(tag);
    row.appendChild(text);
    consoleOutput.appendChild(row);
    consoleOutput.scrollTop = consoleOutput.scrollHeight;
}

window.addEventListener("message", (event) => {
    if (event.source !== previewFrame.contentWindow) return;
    const data = event.data;
    if (!data || data.source !== "neonforge-console") return;

    if (data.type === "clear") {
        clearConsole();
        return;
    }

    appendConsoleLine(data.type || "log", data.message || "");
});

clearConsoleBtn.addEventListener("click", clearConsole);

// --- Welcome Guide Modal ---

function openWelcomeModal() {
    welcomeModal.hidden = false;
}

function closeWelcomeModal() {
    welcomeModal.hidden = true;
    try {
        localStorage.setItem(GUIDE_SEEN_KEY, "1");
    } catch {
        // Ignore storage errors
    }
}

helpBtn.addEventListener("click", openWelcomeModal);
closeModalX.addEventListener("click", closeWelcomeModal);
startCodingBtn.addEventListener("click", closeWelcomeModal);
welcomeModal.addEventListener("click", (e) => {
    if (e.target === welcomeModal) closeWelcomeModal();
});

try {
    if (!localStorage.getItem(GUIDE_SEEN_KEY)) {
        openWelcomeModal();
    }
} catch {
    openWelcomeModal();
}

// --- Storage & URL Compression Helpers ---

function getSavedCode() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

function saveCode(code) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(code));
    } catch {
        // Ignore storage quota or privacy restrictions
    }
}

function loadFromUrl() {
    if (typeof LZString === "undefined") return null;

    try {
        const hash = window.location.hash.replace(/^#/, "");
        if (!hash) return null;

        const params = new URLSearchParams(hash);
        const compressed = params.get("code");
        if (!compressed) return null;

        const decompressed = LZString.decompressFromEncodedURIComponent(compressed);
        if (!decompressed) return null;

        const parsed = JSON.parse(decompressed);
        if (
            typeof parsed.html === "string" ||
            typeof parsed.css === "string" ||
            typeof parsed.javascript === "string"
        ) {
            return {
                html: parsed.html ?? "",
                css: parsed.css ?? "",
                javascript: parsed.javascript ?? ""
            };
        }
    } catch {
        return null;
    }
    return null;
}

function showUrlWarning(urlLength) {
    urlWarningText.textContent = `Warning: Share link is ${urlLength.toLocaleString()} characters long (recommended limit is ${MAX_SAFE_URL_LENGTH.toLocaleString()}). It was copied, though older browsers or chat apps may truncate very long URLs.`;
    urlWarning.hidden = false;
}

function hideUrlWarning() {
    urlWarning.hidden = true;
}

async function copyTextToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return;
    }

    const tempInput = document.createElement("textarea");
    tempInput.value = text;
    tempInput.style.position = "fixed";
    tempInput.style.opacity = "0";
    document.body.appendChild(tempInput);
    tempInput.select();
    document.execCommand("copy");
    document.body.removeChild(tempInput);
}

// --- Live Preview Execution ---

function updatePreview() {
    clearTimeout(debounceTimer);
    if (!models.html || !models.css || !models.javascript) return;

    clearConsole();

    const html = models.html.getValue();
    const css = models.css.getValue();
    const rawJs = models.javascript.getValue();
    const safeJs = rawJs.replace(/<\/script>/gi, "<\\/script>");

    const consoleBridge = `
    (function () {
      function formatVal(val) {
        if (val === null) return "null";
        if (val === undefined) return "undefined";
        if (val instanceof Error) return val.stack || val.message;
        if (typeof val === "object") {
          try {
            return JSON.stringify(val);
          } catch (e) {
            return "[Object]";
          }
        }
        return String(val);
      }

      function send(type, args) {
        window.parent.postMessage({
          source: "neonforge-console",
          type: type,
          message: Array.from(args).map(formatVal).join(" ")
        }, "*");
      }

      ["log", "info", "warn", "error"].forEach(function (method) {
        const original = console[method];
        console[method] = function () {
          send(method, arguments);
          if (original) original.apply(console, arguments);
        };
      });

      console.clear = function () {
        window.parent.postMessage({ source: "neonforge-console", type: "clear" }, "*");
      };

      window.addEventListener("error", function (event) {
        const loc = event.lineno ? " (line " + event.lineno + ")" : "";
        send("error", [event.message + loc]);
      });

      window.addEventListener("unhandledrejection", function (event) {
        const reason = event.reason && event.reason.message ? event.reason.message : event.reason;
        send("error", ["Unhandled Promise Rejection: " + formatVal(reason)]);
      });
    })();
  `;

    const sourceDoc = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>${css}</style>
  <script>${consoleBridge}<\/script>
</head>
<body>
  ${html}
  <script>
    ${safeJs}
  <\/script>
</body>
</html>`;

    previewFrame.srcdoc = sourceDoc;
    saveCode({ html, css, javascript: rawJs });
    statusBadge.textContent = "Saved & Updated";
}

function scheduleUpdate() {
    statusBadge.textContent = "Typing...";
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(updatePreview, DEBOUNCE_MS);
}

// --- Download as Standalone HTML File ---

function downloadAsHtml() {
    if (!models.html || !models.css || !models.javascript) return;

    const html = models.html.getValue();
    const css = models.css.getValue();
    const safeJs = models.javascript.getValue().replace(/<\/script>/gi, "<\\/script>");

    const standaloneDoc = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NeonForge Export</title>
  <style>
${css}
  </style>
</head>
<body>
${html}
  <script>
${safeJs}
  <\/script>
</body>
</html>`;

    const blob = new Blob([standaloneDoc], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "neonforge-project.html";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    statusBadge.textContent = "Downloaded HTML";
}

// --- Monaco Editor Setup ---

require.config({ paths: { vs: MONACO_VS_PATH } });

require(["vs/editor/editor.main"], function () {
    monaco.editor.defineTheme("neon-dark", {
        base: "vs-dark",
        inherit: true,
        rules: [
            { token: "comment", foreground: "626e99", fontStyle: "italic" },
            { token: "keyword", foreground: "ff2a85" },
            { token: "string", foreground: "00f5d4" },
            { token: "number", foreground: "fee440" },
            { token: "tag", foreground: "ff2a85" },
            { token: "attribute.name", foreground: "9b5de5" },
            { token: "attribute.value", foreground: "00f5d4" }
        ],
        colors: {
            "editor.background": "#0f111d",
            "editor.foreground": "#e8ecff",
            "editor.lineHighlightBackground": "#161a2e",
            "editorCursor.foreground": "#00f5d4",
            "editorLineNumber.foreground": "#4a5378",
            "editorLineNumber.activeForeground": "#00f5d4",
            "editor.selectionBackground": "#2a3154"
        }
    });

    const sharedCode = loadFromUrl();
    const initialCode = sharedCode || getSavedCode() || DEFAULT_CODE;

    models = {
        html: monaco.editor.createModel(initialCode.html ?? DEFAULT_CODE.html, "html"),
        css: monaco.editor.createModel(initialCode.css ?? DEFAULT_CODE.css, "css"),
        javascript: monaco.editor.createModel(
            initialCode.javascript ?? DEFAULT_CODE.javascript,
            "javascript"
        )
    };

    editor = monaco.editor.create(editorContainer, {
        model: models.html,
        theme: "neon-dark",
        fontSize: 14,
        lineHeight: 22,
        minimap: { enabled: false },
        automaticLayout: true,
        scrollBeyondLastLine: false,
        tabSize: 2,
        wordWrap: "on",
        padding: { top: 14, bottom: 14 }
    });

    Object.values(models).forEach((model) => {
        model.onDidChangeContent(scheduleUpdate);
    });

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, updatePreview);

    updatePreview();
    if (sharedCode) {
        statusBadge.textContent = "Loaded from Link";
    }
});

// --- UI Event Listeners ---

tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
        const lang = btn.dataset.lang;
        if (!editor || !models[lang]) return;

        tabButtons.forEach((b) => {
            b.classList.remove("active");
            b.setAttribute("aria-selected", "false");
        });
        btn.classList.add("active");
        btn.setAttribute("aria-selected", "true");

        editor.setModel(models[lang]);
        editor.focus();
    });
});

runBtn.addEventListener("click", updatePreview);
downloadBtn.addEventListener("click", downloadAsHtml);

shareBtn.addEventListener("click", async () => {
    if (!models.html || typeof LZString === "undefined") return;

    const payload = JSON.stringify({
        html: models.html.getValue(),
        css: models.css.getValue(),
        javascript: models.javascript.getValue()
    });

    const compressed = LZString.compressToEncodedURIComponent(payload);
    const baseUrl = window.location.href.split("#")[0];
    const shareUrl = `${baseUrl}#code=${compressed}`;

    try {
        history.replaceState(null, "", `#code=${compressed}`);
    } catch {
        window.location.hash = `code=${compressed}`;
    }

    if (shareUrl.length > MAX_SAFE_URL_LENGTH) {
        showUrlWarning(shareUrl.length);
    } else {
        hideUrlWarning();
    }

    try {
        await copyTextToClipboard(shareUrl);
        shareBtn.textContent = "Copied!";
        statusBadge.textContent = "Share Link Copied";

        clearTimeout(shareResetTimer);
        shareResetTimer = setTimeout(() => {
            shareBtn.textContent = "Share";
        }, 2000);
    } catch {
        statusBadge.textContent = "URL Updated";
    }
});

resetBtn.addEventListener("click", () => {
    if (!models.html) return;

    models.html.setValue(DEFAULT_CODE.html);
    models.css.setValue(DEFAULT_CODE.css);
    models.javascript.setValue(DEFAULT_CODE.javascript);

    try {
        history.replaceState(null, "", window.location.pathname + window.location.search);
    } catch {
        window.location.hash = "";
    }

    hideUrlWarning();
    updatePreview();
});

dismissWarningBtn.addEventListener("click", hideUrlWarning);

window.addEventListener("hashchange", () => {
    const shared = loadFromUrl();
    if (!shared || !models.html) return;

    models.html.setValue(shared.html);
    models.css.setValue(shared.css);
    models.javascript.setValue(shared.javascript);
    updatePreview();
    statusBadge.textContent = "Loaded from Link";
});