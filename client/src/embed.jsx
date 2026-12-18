/* widget.js: one script tag adds (a) a floating chat icon and (b) the AI search field in every <div class="afm-search"></div> (or <div id="afm-search">).
   <script src="https://SERVER/widget.js" data-market="au" async></script>
   Optional: data-api (API address, default: where widget.js comes from), data-offset (extra px above the bottom edge). */
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import AiIcon from "./components/AiIcon";
import ChatWidget from "./components/ChatWidget";
import config from "./config";
import { loadWidgetConfig } from "./services/chatApi";
import embedCss from "./styles/embed.css?inline";
import searchCss from "./styles/embed-search.css?inline";
import tokensCss from "./styles/tokens.css?inline";
import widgetCss from "./styles/widget.css?inline";

const script = document.currentScript;
const scriptOrigin = new URL(script?.src || window.location.href).origin;
const data = script?.dataset ?? {};
/* VITE_WIDGET_API: set only when building a copy of widget.js that is hosted away from the API (the old Vercel address);
   the normal build talks to the server it is loaded from. */
window.AFM_WIDGET = {
  apiUrl: data.api || import.meta.env.VITE_WIDGET_API || scriptOrigin,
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

  /* A click or tap anywhere outside the card and the button closes it (the visitor went back to the page), on computers
     and phones. "click", not "pointerdown": a finger that scrolls the page does not close it. Clicks inside the Shadow
     DOM reach the page as clicks on the host, so the host decides. The AI search field opens it again. */
  useEffect(() => {
    if (!open) return;
    const onOutside = (e) => {
      if (!e.composedPath().includes(host)) setOpen(false);
    };
    document.addEventListener("click", onOutside, true);
    return () => document.removeEventListener("click", onOutside, true);
  }, [open, host]);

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
          <span className="afm-launcher__icon">
            <AiIcon tone="light" />
          </span>
          <span className="afm-launcher__line" aria-hidden="true" />
          <span className="afm-launcher__text" aria-hidden="true">
            <span className="afm-launcher__title">{config.labels.launcherTitle}</span>
            <span className="afm-launcher__sub">{config.labels.launcherText}</span>
          </span>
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

/* The AI search field: replaces the site's own search field. A question, a skill ("copywriter") or nothing opens the chat;
   text is sent as the first question. The long placeholder is shown only when it fits completely; otherwise (and always
   below 260 px) the short one, so it is never cut off. */
const NARROW_PX = 260;
let measureCtx = null;
function textWidth(text, font) {
  measureCtx = measureCtx || document.createElement("canvas").getContext("2d");
  if (!measureCtx) return 0;
  measureCtx.font = font;
  return measureCtx.measureText(text).width;
}
function SearchBar({ host }) {
  const [text, setText] = useState("");
  /* small: narrower than 260 px (14 px text also on phones); short: the long placeholder does not fit. */
  const [fit, setFit] = useState({ small: false, short: false });
  const inputRef = useRef(null);

  useEffect(() => {
    const measure = () => {
      const small = host.getBoundingClientRect().width < NARROW_PX;
      const input = inputRef.current;
      let short = true;
      if (!small && input) {
        const style = getComputedStyle(input);
        /* The text size of a field of 260 px or more: 16 px on touch screens, 14 px otherwise (see embed-search.css). */
        const size = window.matchMedia?.("(pointer: coarse)").matches ? "16px" : "14px";
        const room = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 2;
        short = textWidth(config.searchPlaceholder, `${style.fontStyle} ${style.fontWeight} ${size} ${style.fontFamily}`) > room;
      }
      setFit((prev) => (prev.small === small && prev.short === short ? prev : { small, short }));
    };
    measure();
    document.fonts?.ready.then(measure).catch(() => {});
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    return () => observer.disconnect();
  }, [host]);

  function submit(e) {
    e.preventDefault();
    const question = text.trim().slice(0, 1000);
    setText("");
    bus.open(question || undefined);
  }

  const placeholder = fit.short ? config.searchPlaceholderShort || config.searchPlaceholder : config.searchPlaceholder;
  return (
    <form className={`afm-sf${fit.small ? " afm-sf--small" : ""}`} role="search" onSubmit={submit}>
      <input
        ref={inputRef}
        className="afm-sf__input"
        type="text"
        name="afm-question"
        value={text}
        maxLength={1000}
        placeholder={placeholder}
        aria-label={config.searchPlaceholder}
        title={config.searchPlaceholder}
        autoComplete="off"
        enterKeyHint="search"
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit" className="afm-sf__go" aria-label="Ask the AI assistant" title="Ask the AI assistant">
        »
      </button>
    </form>
  );
}

/* The site's CSS can still style the host element itself (e.g. "div { padding: 20px }"); these keep its box intact. */
const HOST_STYLE = {
  display: "block", width: "100%", "max-width": "100%", "min-width": "0", height: "auto", "min-height": "0", "max-height": "none",
  padding: "0", border: "0", "box-sizing": "border-box", float: "none", position: "static", transform: "none",
  overflow: "visible", visibility: "visible", opacity: "1",
};
const FLOAT_HOST_STYLE = {
  display: "block", visibility: "visible", opacity: "1", transform: "none", filter: "none", perspective: "none",
  contain: "none", "backdrop-filter": "none", "will-change": "auto", position: "static", margin: "0", padding: "0", border: "0",
};
const SEARCH_HOSTS = "#afm-search, .afm-search, [data-afm-search]";

async function boot() {
  if (window.__afmWidgetLoaded) return;
  window.__afmWidgetLoaded = true;
  addFonts();
  await loadWidgetConfig();

  const host = document.createElement("div");
  host.id = "afm-widget-host";
  /* An empty div at the end of the page: rules like "div:empty { display: none }" or a transform/filter (which would
     move the fixed icon) must not reach it. */
  for (const [prop, value] of Object.entries(FLOAT_HOST_STYLE)) host.style.setProperty(prop, value, "important");
  document.body.appendChild(host);
  createRoot(shadowFor(host, hostTokens + widgetCss + embedCss)).render(<Launcher host={host} />);

  if (config.homepageSearch) {
    for (const searchHost of document.querySelectorAll(SEARCH_HOSTS)) {
      if (searchHost.dataset.afmMounted) continue;
      searchHost.dataset.afmMounted = "1";
      for (const [prop, value] of Object.entries(HOST_STYLE)) searchHost.style.setProperty(prop, value, "important");
      createRoot(shadowFor(searchHost, searchCss)).render(<SearchBar host={searchHost} />);
    }
  }

  window.AFMWidget = { open: (question) => bus.open(question), close: () => bus.close() };
  window.dispatchEvent(new CustomEvent("afm:ready"));
}

/* Never block the page: start once it is parsed, and keep going even if something fails. */
const start = () => boot().catch((err) => console.warn("[afm-widget]", err?.message || err));
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
else start();
