/* Small, safe Markdown renderer: bold, links, lists, line breaks.
   HTML is escaped FIRST, so only the tags made here can reach the page.
   Only its output may be passed to dangerouslySetInnerHTML. */

import { linkAttrs } from "./links.js";

function esc(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function inline(s) {
  s = esc(s);
  /* The link text may hold one level of square brackets ("Consultant-[Other]"). */
  s = s.replace(/\[((?:[^[\]\n]|\[[^[\]\n]*\])+)\]\(((?:https?:|mailto:)[^)\s]+)\)/g, (_, text, url) => `<a href="${url}"${linkAttrs(url)}>${text}</a>`);
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  return s.replace(/\*\*/g, "");
}

export function renderMarkdown(src) {
  const out = [];
  let kind = null;
  let buf = [];

  function flush() {
    if (!buf.length) return;
    if (kind === "ul" || kind === "ol") out.push("<" + kind + ">" + buf.map((l) => "<li>" + inline(l) + "</li>").join("") + "</" + kind + ">");
    else out.push("<p>" + buf.map(inline).join("<br>") + "</p>");
    buf = [];
    kind = null;
  }

  src.split("\n").forEach((line) => {
    let k = "p";
    let text = line;
    if (/^- /.test(line)) { k = "ul"; text = line.slice(2); }
    else if (/^\d+\. /.test(line)) { k = "ol"; text = line.replace(/^\d+\. /, ""); }
    if (!line.trim()) { flush(); return; }
    if (kind && kind !== k) flush();
    kind = k;
    buf.push(text);
  });
  flush();
  return out.join("");
}
