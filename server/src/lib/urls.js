/* URL rules for crawling and for the admin "Add page" form. */

/* One spelling per path, and the same result when applied again ("/c/Photo&Video", "/c/Photo%26Video" → "/c/Photo%26Video";
   "%2C" → ","). Encoded "/", "?" and "#" stay encoded; "&" is always "%26". */
function canonicalPath(pathname) {
  let p = pathname;
  try {
    p = decodeURI(p);
  } catch {
    /* a stray "%": keep the path as it is */
    return p.replace(/&/g, "%26");
  }
  p = p.replace(/%(2C|3B|3A|40|26|3D|2B|24)/gi, (m) => decodeURIComponent(m));
  return encodeURI(p).replace(/%25(2F|3F|23)/gi, "%$1").replace(/&/g, "%26");
}

/* Absolute, normalised URL on http(s), or null. Drops #hash; keeps the path encoded the same way every time. */
export function normalizeUrl(href, base) {
  try {
    const url = new URL(href, base);
    if (!/^https?:$/.test(url.protocol)) return null;
    url.hash = "";
    url.pathname = url.pathname.replace(/\/{2,}/g, "/");
    url.pathname = canonicalPath(url.pathname);
    if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/$/, "");
    return url.toString();
  } catch {
    return null;
  }
}

const bareHost = (host) => host.toLowerCase().replace(/^www\./, "");

/* True when the URL is on the market's own site (with or without www). */
export function isOnHost(url, baseUrl) {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) && bareHost(u.hostname) === bareHost(new URL(baseUrl).hostname) && !u.username && !u.password;
  } catch {
    return false;
  }
}

/* Path rule from the crawl settings: "/c/" is a prefix, "/faq" matches /faq and /faq/…, "/" is the homepage only. */
export function matchesPath(path, rule) {
  if (rule === "/") return path === "/" || path === "";
  if (rule.endsWith("/")) return path.startsWith(rule);
  return path === rule || path.startsWith(rule + "/");
}

export function pathOf(url) {
  const u = new URL(url);
  return decodeURIComponent(u.pathname) + u.search;
}
