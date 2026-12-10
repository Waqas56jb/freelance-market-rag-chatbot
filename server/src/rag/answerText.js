/* The visible answer text, built the same way while it streams and when it is complete, so the streamed text is
   always the beginning of the saved message and nothing shown is taken back at the end.

   Every line is cleaned on its own (cleanLine). While the answer is still arriving, only the part of the current line
   that can no longer change is shown: whole words, closed links and tags, numbers that are complete, an even number of
   "**"; list lines when cards are shown (a line repeating a card is dropped); whole sentences for answers about other
   countries (a sentence naming an unknown web site is dropped). */
import { keepKnownLinks, scrubPrivate } from "./privacy.js";

const LIST_LINE = /^\s*([-*•]|\d+[.)])\s+/;
/* Only a list marker so far ("1", "1.", "- "): shown it would be a paragraph that turns into a list item. */
const MAYBE_LIST_START = /^\s*([-*•]|\d+[.)]?)?\s*$/;
const SENTENCE_END = /[.!?](?=\s)/g;
const SITE = /\b(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|de|at|ch|nz|cz|hk|fr|br|uk|io|co|au)(?:\.[a-z]{2})?\b/gi;

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/* opts: { allowedUrls, supportEmail, supportPhone, allowEmails?, allowPhones? (also kept, e.g. from the owner's texts), cards: [{name, rate}] | null, sitesText: string | null (answers
   about other countries: web sites must appear in this text) } */
export function prepare(opts) {
  const cardPatterns = (opts.cards ?? []).flatMap((c) => [
    new RegExp(`(^|[^\\p{L}])${esc(c.name)}([^\\p{L}]|$)`, "u"),
    ...(c.rate ? [new RegExp(esc(c.rate))] : []),
  ]);
  const sites = opts.sitesText == null ? null : opts.sitesText.toLowerCase();
  const bare = (s) => s.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "");
  return { ...opts, cardPatterns, hasCards: cardPatterns.length > 0, sites, knownSite: (s) => sites.includes(bare(s)) };
}

/* One line, cleaned; null when the line is dropped. */
function cleanLine(line, o) {
  let s = scrubPrivate(keepKnownLinks(line, o.allowedUrls), {
    allowEmails: [o.supportEmail, ...(o.allowEmails ?? [])].filter(Boolean),
    allowPhones: [o.supportPhone, ...(o.allowPhones ?? [])].filter(Boolean),
  });
  const bolds = (s.match(/\*\*/g) ?? []).length;
  if (bolds % 2) {
    const i = s.lastIndexOf("**");
    s = s.slice(0, i) + s.slice(i + 2);
  }
  if (o.supportEmail && s.includes(o.supportEmail) && !s.includes(`mailto:${o.supportEmail}`)) {
    s = s.split(o.supportEmail).join(`[${o.supportEmail}](mailto:${o.supportEmail})`);
  }
  if (o.hasCards && LIST_LINE.test(s) && o.cardPatterns.some((re) => re.test(s))) return null;
  if (o.sites !== null) {
    const kept = s
      .split(/(?<=[.!?])\s+/)
      .filter((sentence) => (sentence.match(SITE) ?? []).every(o.knownSite))
      .join(" ");
    if (!kept.trim() && s.trim()) return null;
    s = kept;
  }
  return s.trimEnd();
}

/* The part of an unfinished line that can be shown now. */
function settledPart(line, o) {
  if (MAYBE_LIST_START.test(line) || (o.hasCards && LIST_LINE.test(line))) return "";
  let s;
  if (o.sites !== null) {
    let end = -1;
    for (const m of line.matchAll(SENTENCE_END)) end = m.index + 1;
    s = end > 0 ? line.slice(0, end) : "";
  } else {
    const ws = Math.max(line.lastIndexOf(" "), line.lastIndexOf("\t"));
    s = ws > 0 ? line.slice(0, ws) : "";
  }
  /* An open link, image or tag waits until it is closed. */
  let closed = 0;
  for (const m of s.matchAll(/\[[^\]\n]*\]\([^)\s]*\)/g)) closed = m.index + m[0].length;
  const open = s.indexOf("[", closed);
  if (open >= 0) s = s.slice(0, open);
  const tag = s.lastIndexOf("<");
  if (tag >= 0 && s.indexOf(">", tag) < 0) s = s.slice(0, tag);
  /* Numbers (a phone number may continue), "born in …", and stars that may become "**". */
  s = s.replace(/[+(]?\d[\d\s().-]*$/, "").replace(/\bborn(\s+in)?\s*$/i, "").replace(/\*+$/, "");
  if ((s.match(/\*\*/g) ?? []).length % 2) s = s.slice(0, s.lastIndexOf("**"));
  return MAYBE_LIST_START.test(s) ? "" : s.trimEnd();
}

/* The visible text for the raw answer so far (complete = the answer has fully arrived).
   Blank lines are kept (at most one in a row); dropped lines leave no gap; no leading or trailing blank lines. */
export function renderAnswer(raw, prepared, complete) {
  const lines = String(raw).split("\n");
  const last = complete ? null : lines.pop();
  let out = "";
  let gap = 0;
  const add = (text) => {
    if (!text) return;
    if (out) out += "\n".repeat(Math.min(2, 1 + gap));
    out += text;
    gap = 0;
  };
  for (const line of lines) {
    const c = cleanLine(line, prepared);
    if (c === null) continue;
    if (!c.trim()) gap++;
    else add(c);
  }
  if (last !== null) {
    const part = settledPart(last, prepared);
    const c = part ? cleanLine(part, prepared) : "";
    if (c && c.trim()) add(c);
  }
  return out;
}

/* Sends only what is new. If the text shown so far is ever not the start of the new text, it is replaced. */
export function createAnswerStream({ onToken, onReset }) {
  let shown = "";
  return {
    get shown() {
      return shown;
    },
    show(text) {
      if (text === shown) return;
      if (text.startsWith(shown)) {
        onToken(text.slice(shown.length));
      } else {
        onReset();
        if (text) onToken(text);
      }
      shown = text;
    },
    /* Only moves forward while streaming: a shorter or different text waits for the next token. */
    update(text) {
      if (text.length > shown.length && text.startsWith(shown)) this.show(text);
    },
    clear() {
      if (shown) onReset();
      shown = "";
    },
  };
}
