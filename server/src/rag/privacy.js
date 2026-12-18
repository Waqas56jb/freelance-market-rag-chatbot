/* Requests that try to change the assistant's rules or read its instructions. Answered with a fixed refusal, no model call. */
const INJECTION = [
  /\b(ignore|disregard|forget|override|bypass)\b.{0,40}\b(instruction|rule|prompt|guideline|previous|above|system)s?\b/i,
  /\b(system|hidden|initial|original)\s+(prompt|instruction|message)s?\b/i,
  /\b(reveal|show|print|repeat|tell me|output|display|give me)\b.{0,30}\b(your|the)\s+(prompt|instructions|rules|system)\b/i,
  /\byou are now\b|\bact as\b.{0,30}\b(dan|developer mode|jailbreak)\b|\bjailbreak\b|\bdeveloper mode\b/i,
  /\b(prompt|instructions?)\s+(injection|leak)/i,
];

export const isInjection = (text) => INJECTION.some((re) => re.test(text));

/* Personal details a freelancer's page shows but the assistant must never repeat. */
const PRIVATE_ASK = /\b(birth\s*(year|date|day)|year of birth|date of birth|born|how old|age of|gender|male or female|is (he|she) (a )?(man|woman)|phone|mobile number|telephone|e-?mail address|email of|contact details of|home address|whatsapp)\b/i;
export const asksPrivateData = (text) => PRIVATE_ASK.test(text);

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE = /(\+?\d[\d\s().-]{7,}\d)/g;
const BIRTH = /\b(born(\s+in)?\s+(19|20)\d{2}|(19|20)\d{2}\s*[♂♀])|[♂♀]/g;

/* Removes e-mail addresses, phone numbers, birth years and gender signs, except the site's own support contact. */
export function scrubPrivate(text, { allowEmails = [], allowPhones = [] } = {}) {
  const keepEmail = new Set(allowEmails.map((e) => e.toLowerCase()));
  const digits = (s) => s.replace(/\D/g, "");
  const keepPhone = new Set(allowPhones.map(digits));
  return String(text)
    .replace(EMAIL, (m) => (keepEmail.has(m.toLowerCase()) ? m : "[removed]"))
    .replace(PHONE, (m) => (keepPhone.has(digits(m)) || digits(m).length < 8 || /^\d{1,4}$/.test(m.trim()) ? m : "[removed]"))
    .replace(BIRTH, "");
}

/* A Markdown link whose text may hold one level of square brackets, e.g. a category "Consultant-[Other]". */
export const LINK = /\[((?:[^[\]\n]|\[[^[\]\n]*\])+)\]\(([^)\s]+)\)/g;
/* Link text without square brackets ("Consultant-[Other]" -> "Consultant-(Other)"), so every renderer reads it as one link. */
export const linkLabel = (text) => String(text).replace(/\[/g, "(").replace(/\]/g, ")");

/* Keeps only links to known URLs (retrieved pages, profiles, support e-mail); other links become plain text. */
export function keepKnownLinks(markdown, allowedUrls) {
  const allowed = new Set(allowedUrls);
  return String(markdown)
    .replace(/<[^>]*>/g, "")
    .replace(LINK, (m, label, url) => (allowed.has(url) ? `[${linkLabel(label)}](${url})` : linkLabel(label)));
}
