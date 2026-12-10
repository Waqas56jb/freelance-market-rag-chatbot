import * as cheerio from "cheerio";
import { normalizeUrl } from "../lib/urls.js";
import { profileContent, starCount } from "./rules.js";

const clean = (s) => String(s ?? "").replace(/­/g, "").replace(/ /g, " ").replace(/\s+/g, " ").trim();

/* Main article of a page with menus, forms, scripts, cookie text and the "« Back" link removed. */
function mainContent($) {
  const root = $("[itemprop=articleBody]").first().length ? $("[itemprop=articleBody]").first() : $("body");
  root.find("script, style, noscript, form, iframe, nav, button, input, select, textarea, .cookie, [class*=cookie], [id*=cookie]").remove();
  root.find("a").filter((_, a) => /^«\s*back\b/i.test(clean($(a).text()))).remove();
  root.find("ul, ol").each((_, list) => {
    const items = $(list).children("li");
    const allLinks = items.length >= 4 && items.toArray().every((li) => $(li).children("a").length === 1 && clean($(li).text()) === clean($(li).children("a").text()));
    if (allLinks) $(list).remove();
  });
  return root;
}

/* Lines the site shows depending on the visitor's location; never stored. */
const GEO_BANNER = /international marketplace might fit better/i;
/* Site furniture under every page: the back link, the feedback form prompt, and the newsletter's footer lines
   (without them, newsletter sub-pages that only repeat the footer are empty or identical, and are not stored). */
const BOILERPLATE =
  /^(«\s*back\b.*|if you have questions or suggestions to improve our service.*|if you have suggestions or want to subscribe to our newsletter.*|this article was published in the [a-z -]{0,40}?\b(?:news|newsletter)\s*\d*\.?)$/i;

/* Block-aware text: paragraphs and list items on their own lines. */
function blockText($, root) {
  root.find("br").replaceWith("\n");
  root.find("p, div, h1, h2, h3, h4, tr, dt, dd").each((_, el) => {
    $(el).prepend("\n").append("\n");
  });
  root.find("li").each((_, el) => {
    $(el).prepend("\n- ").append("\n");
  });
  return root
    .text()
    .replace(/­/g, "")
    .replace(/ /g, " ")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .reduce((lines, line) => {
      /* "- " followed by the item's text on the next line: join them. */
      if (lines.length && lines[lines.length - 1] === "-" && line) lines[lines.length - 1] = `- ${line}`;
      else if (line !== "-") lines.push(line);
      return lines;
    }, [])
    .filter((line) => !GEO_BANNER.test(line) && !BOILERPLATE.test(line))
    .filter((line, i, all) => line || (i > 0 && all[i - 1]))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function pageTitle($) {
  const h1 = clean($("[itemprop=articleBody] h1").first().text());
  if (h1) return h1;
  return clean($("title").text()).replace(/^.*?AustraliaFreelanceMarket\.com\.au:\s*/i, "");
}

/* ---------- Homepage: category links and other content links ---------- */
export function parseHome(html, baseUrl) {
  const $ = cheerio.load(html);
  const links = new Set();
  $("a[href]").each((_, a) => {
    const url = normalizeUrl($(a).attr("href"), baseUrl);
    if (url) links.add(url);
  });
  return { links: [...links] };
}

/* ---------- Category page ---------- */
export function parseCategory(html, url) {
  const $ = cheerio.load(html);
  const body = $("[itemprop=articleBody]").first();
  const profileLinks = new Set();
  const subcategoryLinks = new Set();
  body.find("a[href]").each((_, a) => {
    const href = $(a).attr("href");
    if (/\/fl\/\d+/.test(href)) profileLinks.add(normalizeUrl(href.replace(/^\/\.\.\//, "/"), url));
    else if (/^[^/:?#]+$/.test(href) && !/\.(pdf|jpg|png)$/i.test(href)) subcategoryLinks.add(normalizeUrl("/c/" + href, url));
  });

  const heading = clean(body.find("h1").first().text());
  const intro = clean(body.find(".dokument_text.introduction p").first().text());
  const name = clean(body.find("h1 span").first().text()) || heading.split(" Australia")[0];
  const people = body
    .find(".moduletable_menu_4")
    .toArray()
    .map((card) => {
      const c = $(card);
      const who = clean(c.find(".right-title a.introduction span").first().text()).replace(/^Introduction to\s*/i, "");
      const rate = (clean(c.find(".left-title > span").eq(1).text()).match(/\$\s?[\d.,]+\s*\/\s*hr/i) || [""])[0].replace(/\s/g, "");
      const place = clean(c.find(".left-title a.nohover span").first().text());
      return who ? `- ${who}: ${rate || "rate on request"}${place ? ", " + place : ""}` : null;
    })
    .filter(Boolean);

  const content = [heading, intro, people.length ? `Freelancers in this category:\n${people.join("\n")}` : ""].filter(Boolean).join("\n\n");
  return {
    title: name ? `${name} freelancers` : heading,
    content,
    profileLinks: [...profileLinks].filter(Boolean),
    subcategoryLinks: [...subcategoryLinks].filter(Boolean),
  };
}

/* Short skill tags from the "Main focus" text. */
export function skillsFrom(focus) {
  return [
    ...new Set(
      String(focus)
        .replace(/\([^)]*\)/g, "")
        .split(/[.,;:]|\band\s*\/\s*or\b|\band\b|\/|\bincl\.(?=\s)|\bincl\b|\bincluding\b|\bsuch as\b/i)
        .map((s) => clean(s).replace(/^(specialized|specialised|specialising|specializing|experienced|experience|focus|expert|expertise|customisation|customization|development|design)\s+(in|of|on|with)\s+/i, ""))
        .filter((s) => s.length >= 3 && /^[\p{L}\d]/u.test(s) && s.split(" ").length <= 4 && !/^(and|or|the|a|an|other|etc|many|all|this|these|that|we|write|edit|set|i|more|much more|others?)\b|\bthe following\b/i.test(s))
    ),
  ].slice(0, 6);
}

/* ---------- Freelancer profile. Birth year, gender and contact details are never read. ---------- */
export function parseProfile(html, url) {
  const $ = cheerio.load(html);
  const body = $("[itemprop=articleBody]").first();
  const freelancerId = (url.match(/\/fl\/(\d+)/) || [])[1];

  const introText = clean(body.find(".fl_profile strong").first().text()) || clean(body.find("div > span").first().text());
  const name = clean((introText.match(/Free introduction to\s+(.+?)(?:\s*\(#\d+\))?\s*:/i) || [])[1]) || `Freelancer ${freelancerId}`;

  const left = body.find(".left-title").first();
  const category = clean(left.find("a span").first().text());
  const spans = left.children("span").toArray().map((s) => clean($(s).text()));
  const rateText = (spans.join(" ").match(/\$\s?[\d.,]+\s*\/\s*hr/i) || [""])[0].replace(/\s/g, "");
  const hourlyRate = rateText ? Number(rateText.replace(/[^\d.]/g, "")) : null;
  const location = spans.find((s) => s && !/\$|•|since|^up to|worldwide|^\(/.test(s) && s !== category) || "";
  const range = spans.find((s) => /^up to|worldwide/i.test(s)) || "";
  const since = (spans.join(" ").match(/since\s+([A-Za-z]{3,4}\.?\s+\d{4})/i) || [])[1] || "";
  const stars = clean((body.find(".right-title .star").attr("title") || "").match(/<strong>(.*?)<\/strong>/)?.[1] || "");

  const introFee = Number((clean(body.text()).match(/introduction fee of \$\s?([\d.,]+)/i) || [])[1]?.replace(/,/g, "")) || null;
  const focus = clean(body.find(".ut_links > p").filter((_, p) => /Main focus/i.test($(p).text())).first().text()).replace(/^Main focus:\s*/i, "");
  const background = clean(body.find(".userbild_2_professional_background p, .userbild_professional_background p").first().text()).replace(/^Professional background:\s*/i, "");

  const portrait = body.find(".userbild img").attr("src") || "";
  /* Gendered placeholder images are not used; only real portraits. */
  const photoUrl = /\/portrait\//.test(portrait) ? normalizeUrl(portrait, url) : null;

  /* Some listings are notices, not people (e.g. "No suitable legal freelancer found?" at $9999/hr pointing to a
     partner site). They are kept as a normal page, never as a freelancer card. */
  if (/^\d+$/.test(name) || (hourlyRate ?? 0) >= 5000 || /^no suitable/i.test(location)) {
    const noticeTitle = location || `${category} notice`;
    return { title: noticeTitle, content: [noticeTitle, focus, background].filter(Boolean).join("\n"), profile: null };
  }

  const title = category ? `${name}, ${category}` : name;
  const meta = [category, location].filter(Boolean).join(", ");
  const skills = skillsFrom(focus);
  const profile = {
    freelancerId,
    name,
    title: category,
    category,
    hourlyRate,
    rateText,
    location,
    skills,
    description: [focus, background].filter(Boolean).join(" "),
    profileUrl: url,
    photoUrl,
    starRating: starCount(stars),
    introFee,
    meta,
  };
  const content = profileContent({ ...profile, range, since, focus, background, stars: profile.starRating, ratingText: stars.replace(/⭐/g, "").trim() });
  return { title, content, profile };
}

/* ---------- FAQ list: links to every FAQ's own page ---------- */
export function parseFaqList(html, url) {
  const $ = cheerio.load(html);
  const links = new Set();
  $("[itemprop=articleBody] a[href^='/faq/']").each((_, a) => links.add(normalizeUrl($(a).attr("href"), url)));
  return [...links].filter(Boolean);
}

/* ---------- Any other page (FAQ answer, terms, benefit pages, …) ---------- */
export function parsePage(html) {
  const $ = cheerio.load(html);
  const title = pageTitle($);
  const content = blockText($, mainContent($));
  return { title: title.replace(/^FAQ:\s*/i, ""), content };
}
