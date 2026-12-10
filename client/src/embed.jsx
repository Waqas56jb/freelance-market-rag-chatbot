/* widget.js: one script tag adds (a) a floating chat icon and (b) the inline search bar in <div id="afm-search">.
   <script src="https://SERVER/widget.js" data-market="au" async></script>
   Optional: data-api (API address, default: where widget.js comes from), data-offset (extra px above the bottom edge). */
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import AssistantCharacter from "./components/AssistantCharacter";
import ChatWidget from "./components/ChatWidget";
import Icon from "./components/Icon";
import config from "./config";
import { loadWidgetConfig } from "./services/chatApi";
import embedCss from "./styles/embed.css?inline";
import searchCss from "./styles/embed-search.css?inline";
import tokensCss from "./styles/tokens.css?inline";
import widgetCss from "./styles/widget.css?inline";

const script = document.currentScript;
const scriptOrigin = new URL(script?.src || window.location.href).origin;
const data = script?.dataset ?? {};
window.AFM_WIDGET = {
  apiUrl: data.api || scriptOrigin,
  market: data.market || "au",
  ...(window.AFM_WIDGET || {}),
};

const FONTS = [
  ["Bitter", 700, "bitter-latin-700-normal.woff2"],
  ["Work Sans", 400, "work-sans-latin-400-normal.woff2"],
  ["Work Sans", 500, "work-sans-latin-500-normal.woff2"],
  ["Work Sans", 600, "work-sans-latin-600-normal.woff2"],
];

/* @font-face does not work inside a Shadow DOM, so the fonts are declared once on the page. Only our own font names. */
function addFonts() {
  if (document.getElementById("afm-fonts")) return;
  const style = document.createElement("style");
  style.id = "afm-fonts";
  style.textContent = FONTS.map(
    ([family, weight, file]) =>
      `@font-face{font-family:"${family}";font-style:normal;font-weight:${weight};font-display:swap;src:url("${scriptOrigin}/widget-fonts/${file}") format("woff2");}`
  ).join("");
  document.head.appendChild(style);
}

/* Token variables belong to :host inside a Shadow DOM. */
const hostTokens = tokensCss.replace(/:root/g, ":host");

function shadowFor(host, css) {
  const root = host.shadowRoot || host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = css;
  root.appendChild(style);
  const mount = document.createElement("div");
  root.appendChild(mount);
  return mount;
}

/* Questions from the search bar (or window.AFMWidget.open) reach the chat through here. */
const listeners = new Set();
const bus = {
  open: (question) => listeners.forEach((fn) => fn({ type: "open", question })),
  close: () => listeners.forEach((fn) => fn({ type: "close" })),
  on: (fn) => (listeners.add(fn), () => listeners.delete(fn)),
};

/* Height of fixed bars at the bottom of the page (cookie banners), so the icon sits above them. */
function bottomObstruction(ignore) {
  const h = window.innerHeight;
  let lift = 0;
  for (const x of [8, window.innerWidth / 2, window.innerWidth - 8]) {
    for (const el of document.elementsFromPoint(x, h - 4)) {
      if (el === ignore || el === document.body || el === document.documentElement) continue;
      const style = getComputedStyle(el);
      if (style.position !== "fixed" && style.position !== "sticky") continue;
      if (style.visibility === "hidden" || style.display === "none" || Number(style.opacity) === 0) continue;
      const rect = el.getBoundingClientRect();
      if (rect.bottom >= h - 2 && rect.height > 0 && rect.height < h * 0.5) lift = Math.max(lift, h - rect.top);
    }
  }
  return Math.round(lift);
}

function Launcher({ host }) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [question, setQuestion] = useState(null);
  const launcherRef = useRef(null);
  const panelRef = useRef(null);

  useEffect(
    () =>
      bus.on((event) => {
        if (event.type === "close") return setOpen(false);
        setMounted(true);
        setOpen(true);
        if (event.question) setQuestion(event.question);
      }),
    []
  );

  /* Keep the icon above cookie bars: measured now, when the page changes, and on resize. */
  useEffect(() => {
    const extra = Number(data.offset) || 0;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => host.style.setProperty("--afm-offset", `${bottomObstruction(host) + extra}px`));
    };
    measure();
    const observer = new MutationObserver(measure);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class", "hidden"] });
    window.addEventListener("resize", measure);
    const slow = setInterval(measure, 2000);
    const stopSlow = setTimeout(() => clearInterval(slow), 20000);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      clearInterval(slow);
      clearTimeout(stopSlow);
    };
  }, [host]);

  /* Escape closes; focus moves into the card and back to the icon. */
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    const t = setTimeout(() => panelRef.current?.querySelector("button, input")?.focus(), 60);
    return () => {
      window.removeEventListener("keydown", onKey);
      clearTimeout(t);
    };
  }, [open]);

  function close() {
    setOpen(false);
    launcherRef.current?.focus();
  }

  const classes = [config.position === "Bottom left" && "afm-left", open && "afm-open", !config.floatingIcon && "afm-no-launcher"].filter(Boolean).join(" ");

  return (
    <div className={classes}>
      {config.floatingIcon && (
        <button
          ref={launcherRef}
          type="button"
          className="afm-launcher"
          aria-label={config.labels.open}
          aria-expanded={open}
          onClick={() => (open ? close() : bus.open())}
        >
          <AssistantCharacter variant="face" />
          <span className="afm-launcher__dot" aria-hidden="true" />
        </button>
      )}
      {mounted && (
        <div className="afm-panel" ref={panelRef} hidden={!open} role="dialog" aria-label={config.labels.widget}>
          <ChatWidget question={question} onQuestionTaken={() => setQuestion(null)} onClose={close} />
        </div>
      )}
    </div>
  );
}

function SearchBar() {
  const [text, setText] = useState("");

  function submit(e) {
    e.preventDefault();
    const question = text.trim();
    if (!question) return;
    setText("");
    bus.open(question.slice(0, 1000));
  }

  return (
    <form className="afm-search" role="search" onSubmit={submit}>
      <span className="afm-search__icon"><Icon name="search" /></span>
      <input
        type="text"
        value={text}
        maxLength={1000}
        placeholder={config.searchPlaceholder}
        aria-label={config.searchPlaceholder}
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit" className="afm-search__go">
        <Icon name="send" />
        <span>{config.labels.ask}</span>
      </button>
    </form>
  );
}

async function boot() {
  if (window.__afmWidgetLoaded) return;
  window.__afmWidgetLoaded = true;
  addFonts();
  await loadWidgetConfig();

  const host = document.createElement("div");
  host.id = "afm-widget-host";
  document.body.appendChild(host);
  createRoot(shadowFor(host, hostTokens + widgetCss + embedCss)).render(<Launcher host={host} />);

  const searchHost = document.getElementById("afm-search");
  if (searchHost && config.homepageSearch) {
    createRoot(shadowFor(searchHost, hostTokens + searchCss)).render(<SearchBar />);
  }

  window.AFMWidget = { open: (question) => bus.open(question), close: () => bus.close() };
  window.dispatchEvent(new CustomEvent("afm:ready"));
}

/* Never block the page: start once it is parsed, and keep going even if something fails. */
const start = () => boot().catch((err) => console.warn("[afm-widget]", err?.message || err));
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
else start();
