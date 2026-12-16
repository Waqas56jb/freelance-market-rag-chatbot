/* Where a link from the chat opens.
   - Pages of the website the widget is on open in the same tab, like any link on the site. The conversation is kept
     (same browser, 24 hours), so the visitor finds it again by opening the assistant on the next page.
   - Other websites (e.g. a sister site abroad) open in a new tab, so the visitor does not leave the client's site.
   - mailto: and tel: open the mail or phone app; no tab needed.
   On the demo and test pages the client's website counts as another site, so links there open a new tab. */
const bareHost = (host) => host.replace(/^www\./i, "").toLowerCase();

export function opensInSameTab(url) {
  try {
    const target = new URL(url, window.location.href);
    if (target.protocol !== "http:" && target.protocol !== "https:") return true;
    return bareHost(target.hostname) === bareHost(window.location.hostname);
  } catch {
    return false;
  }
}

/* For JSX: <a href={url} {...linkProps(url)}> */
export const linkProps = (url) => (opensInSameTab(url) ? {} : { target: "_blank", rel: "noopener" });

/* For HTML built as text (Markdown). The URL is already escaped. */
export const linkAttrs = (url) => (opensInSameTab(url) ? "" : ' target="_blank" rel="noopener"');
