# Adding the chat to the website (Joomla 4)

One script tag adds two things:

1. **A floating chat icon** in the bottom corner of every page. On phones the chat opens full screen. The icon moves up when a cookie bar covers the bottom of the screen.
2. **A search bar** ("Ask about freelancers, fees or introductions") wherever the page has `<div id="afm-search"></div>`, usually on the home page. Typing a question there opens the chat and asks it.

The script loads `async`, so it never slows the page down. It draws everything inside Shadow DOM: the site's CSS cannot change the chat, and the chat's CSS cannot change the site.

## The code

Copy the exact code from the admin: **Widget Settings → Embed code**. It looks like this (with the real server address):

```html
<script src="https://freelance-market-api.vercel.app/widget.js" data-market="au" async></script>
```

| Attribute | Meaning |
|---|---|
| `src` | the chat server's `widget.js` |
| `data-market` | market code, `au` |
| `data-api` | optional: API address, if it is not the same server as `widget.js` |

For the search bar, put this where it should appear:

```html
<div id="afm-search"></div>
```

The colours, texts, popular questions, position (bottom right / left), and whether the icon and the search bar are shown are all set in the admin under **Widget Settings**. The site picks up changes within a minute, without touching Joomla again.

## Joomla 4: step by step

### Step 1: let Joomla keep the script tag
Joomla's editor removes `<script>` tags by default.

1. **System → Global Configuration → Text Filters.**
2. For **Super Users**, set *Filter Type* to **No Filtering**, then Save.
3. **Users → Manage →** your user **→ Basic Settings → Editor: "Editor - None"** (or CodeMirror), then Save. TinyMCE also strips empty `<div>`s, so use one of these editors for steps 2 and 3.

### Step 2: the floating icon on every page
**Option A (recommended): a Custom module.** No template files are changed, so template updates cannot remove it.

1. **Content → Site Modules → New → Custom.**
2. Title: `AFM Chat`, *Show Title*: Hide.
3. Paste the `<script …>` line into the content box.
4. **Position:** a position used on every page, ideally one near the bottom, e.g. `debug` or `footer` in Cassiopeia.
5. **Menu Assignment** tab: **On all pages**.
6. **Save & Close.** The module must be *Published*.

**Option B: the template.** Paste the line just before `</body>` in **System → Site Templates → (your template) → index.php**. In Joomla 4.1 and later, make a **child template** first, so that an update does not overwrite the change.

### Step 3: the search bar on the home page
1. Open the home page article (**Content → Articles**), or make a second Custom module placed on the home page only.
2. Switch the editor to *Toggle Editor* / code view, and paste `<div id="afm-search"></div>` where the bar should appear.
3. Save.

If `<div id="afm-search">` is not on a page, no search bar is shown there. The floating icon still works.

### Step 4: Content Security Policy (only if the site uses one)
If **System → Plugins → HTTP Headers** has *Content Security Policy* switched on, allow the chat server:

```
script-src  'self' https://freelance-market-api.vercel.app
connect-src 'self' https://freelance-market-api.vercel.app
font-src    'self' https://freelance-market-api.vercel.app
img-src     'self' https://www.australiafreelancemarket.com.au data:
style-src   'self' 'unsafe-inline'
```

### Step 5: allow the site in the server settings
The server answers only sites listed in `CORS_ORIGINS`. Make sure it contains the site's address(es), with and without `www.` if both are used:

```
https://www.australiafreelancemarket.com.au,https://australiafreelancemarket.com.au
```

### Step 6: check
1. Open the site in a private window. The chat icon appears in the corner after the page has loaded.
2. Click **Accept** on the cookie bar: the icon moves back down.
3. Ask "What does it cost?": an answer with a "Source" link appears.
4. Ask "Find a copywriter": freelancer cards appear, and each opens the profile.
5. On a phone, the chat fills the screen, and the ✕ closes it.
6. On the home page, the search bar is visible; asking there opens the chat.

## Controlling the chat from your own code (optional)

```html
<button onclick="AFMWidget.open('How do I register as a freelancer?')">Ask about registration</button>
<script>
  window.addEventListener("afm:ready", () => console.log("chat ready"));
  // AFMWidget.open(question?)  AFMWidget.close()
</script>
```

## Removing it
Unpublish or delete the *AFM Chat* module (or remove the line from the template), and remove `<div id="afm-search"></div>`. Nothing else on the site was changed.

## Problems

| What you see | Why / what to do |
|---|---|
| No icon at all | The script tag was stripped. Look for `widget.js` in the page source; redo Step 1. Also check that *Floating chat icon* is on in Widget Settings |
| The icon shows, but answers say "Sorry, I can't reach the assistant right now" | The site's address is missing from `CORS_ORIGINS`, the server is down (check `/health`), or CSP `connect-src` blocks it |
| Plain fonts | CSP `font-src` blocks the server |
| No search bar | `<div id="afm-search"></div>` is missing or was stripped by TinyMCE, or *Search bar on the homepage* is off |
| The icon is hidden behind something | Something other than a cookie bar covers the corner. Choose *Bottom left* in Widget Settings |
