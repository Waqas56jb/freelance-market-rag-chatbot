# Adding the chat to the website (Joomla 4)

Two lines of code:

| | Code | Where |
|---|---|---|
| **Line 1** | `<script src="https://fmrc-api-821979363350.asia-northeast1.run.app/widget.js" data-market="au" async></script>` | once, on every page (template, before `</body>`, or a Custom module on all pages) |
| **Line 2** | `<div class="afm-search"></div>` | in the **"Find a freelancer"** box, in place of the old "Enter search term" field |

The server runs on Google Cloud Run (https://fmrc-api-821979363350.asia-northeast1.run.app). The old Line 1 with `https://freelance-market-api.vercel.app/widget.js` keeps working too (that copy of `widget.js` talks to the same Cloud Run server), but use the new address for new installations.

- **Line 1** adds the floating **"AI Assistant – How can I help you?"** button (a slim dark-blue pill with a chat-bubble sign, 75% opaque so the page shows through) in the bottom corner of every page. On phones it is only the round chat sign. A click opens the chat straight away: the greeting with the popular questions as buttons, no cover page. On phones the chat is a smaller card above the round sign (at most about three quarters of the screen), so the page stays visible above it. The button moves up when a cookie bar covers the bottom of the screen. The chat closes with its × button, the round sign, Escape, or a click or tap anywhere on the page outside it (also on phones; scrolling the page does not close it).
- **Links in answers:** links to pages of the website the widget is on (e.g. a profile or an FAQ) open **in the same tab**, like every other link on the site; the conversation is kept, and it is there again when the visitor opens the assistant on the next page. Links to other websites open in a new tab. In practice answers contain no links to other websites: links are only made to pages of the client's own site, freelancer profiles and the support e-mail. Freelance Market's own sites in other countries (Freelance-Market.de, www.freelance-market.com, www.Freelance-Market.fr) can be named as plain text, only when the client's own pages name them; competitors are never linked, and named only when the visitor names them first ("Why should I use you instead of Upwork?"), because the client's pages name none. On the test pages the client's site counts as another site, so links there open a new tab.
- **Line 2** shows the **AI search field** ("Ask our AI assistant or search for a freelancer", with a "»" button). It looks like the site's own search field and fills the whole width of the box, from about 180 px up to full width, on desktops and phones. Below 260 px it shows the shorter text "Ask our AI assistant". Typing a question or just a skill ("copywriter", "IT programmer Sydney") and pressing Enter or "»" opens the chat and asks it. An empty field just opens the chat. The field and the floating icon share one conversation.

Line 2 does nothing without Line 1. Line 2 can be used on as many pages and boxes as needed.

The script loads `async`, so it never slows the page down. It draws everything inside Shadow DOM: the site's CSS cannot change the chat or the field, and the chat's CSS cannot change the site.

Both lines are also in the admin: **Widget Settings → Embed code**, each with a *Copy* button.

| Attribute | Meaning |
|---|---|
| `src` | the chat server's `widget.js` |
| `data-market` | market code, `au` |
| `data-api` | optional: API address, if it is not the same server as `widget.js` |

The colours, texts, popular questions, position (bottom right / left), the **search field text** (long and short), and whether the icon and the search field are shown are all set in the admin under **Widget Settings**. The site picks up changes within a minute, without touching Joomla again.

## Joomla 4: step by step

### Step 1: let Joomla keep the code
Joomla's editor removes `<script>` tags and empty `<div>`s by default.

1. **System → Global Configuration → Text Filters.**
2. For **Super Users**, set *Filter Type* to **No Filtering**, then Save.
3. **Users → Manage →** your user **→ Basic Settings → Editor: "Editor - None"** (or CodeMirror), then Save. TinyMCE strips empty `<div>`s, so use one of these editors for steps 2 and 3.

### Step 2: Line 1, the floating icon on every page
**Option A: the template.** **System → Site Templates → Cassiopeia Details and Files → index.php.** Paste Line 1 on its own line just before `</body>` (near the end of the file), then **Save**. In Joomla 4.1 and later, make a **child template** first (*Create Child Template* button), so that a Joomla update does not overwrite the change.

**Option B: a Custom module** (no template files are changed).

1. **Content → Site Modules → New → Custom.**
2. Title: `AFM Chat`, *Show Title*: Hide.
3. Paste Line 1 into the content box.
4. **Position:** a position used on every page, e.g. `debug` or `footer` in Cassiopeia.
5. **Menu Assignment** tab: **On all pages**.
6. **Save & Close.** The module must be *Published*.

### Step 3: Line 2, replace the old search field in "Find a freelancer"
The site has **two** "Find a freelancer" boxes: one in the left column (desktop) and one in the main column that is shown only on phones. Do this in both.

1. **Content → Site Modules**, open the module that shows "Find a freelancer" (search for "Find a freelancer" or "search").
2. Switch to the code view (*Toggle Editor*, or "Editor - None" from Step 1).
3. Find the old search form. It starts with `<div id="nav-search"` (in the phone box: `<div id="nav-search-2"`) and contains `placeholder="Enter search term"` and the `»` button:

   ```html
   <div id="nav-search" style="display: flex;">
     <form action="https://www.australiafreelancemarket.com.au/s" method="get" class="border-bottom-form">
       … <input name="se" … placeholder="Enter search term"> … <input type="submit" value="»" …>
     </form>
   </div>
   ```

4. Delete that whole block, from `<div id="nav-search"` up to and including its closing `</div>`, and put Line 2 in its place:

   ```html
   <div class="afm-search"></div>
   ```

5. Leave the heading and the category list as they are. **Save & Close**, then repeat for the other box.

If the search form is not in a module but in the template (e.g. `html/` overrides or `index.php`), replace it there in the same way.

To bring the old field back, put the old block back in place of Line 2 (keep a copy of it before deleting).

**Or hide the old field instead of deleting it.** Put Line 2 just above the old `<div id="nav-search"` block (and above `<div id="nav-search-2"` in the phone box), leave the old block where it is, and hide it with one CSS rule. In Cassiopeia: **System → Site Templates → Cassiopeia Details and Files → css → user.css** (create the file `user.css` in `media/templates/site/cassiopeia/css/` with *New File* if it does not exist), add:

```css
#nav-search, #nav-search-2 { display: none !important; }
```

and Save. To bring the old field back, remove the rule. (Deleting the block is cleaner: the hidden form stays in the page.)

### Step 4: Content Security Policy (only if the site uses one)
If **System → Plugins → HTTP Headers** has *Content Security Policy* switched on, allow the chat server:

```
script-src  'self' https://fmrc-api-821979363350.asia-northeast1.run.app
connect-src 'self' https://fmrc-api-821979363350.asia-northeast1.run.app
font-src    'self' https://fmrc-api-821979363350.asia-northeast1.run.app
img-src     'self' https://www.australiafreelancemarket.com.au data:
style-src   'self' 'unsafe-inline'
```

If the site still uses the old Line 1 (`freelance-market-api.vercel.app/widget.js`), add `https://freelance-market-api.vercel.app` to `script-src` and `font-src` as well: that file and its fonts come from Vercel, the answers from Cloud Run.

### Step 5: allow the site in the server settings
The server answers only sites listed in `CORS_ORIGINS` (Cloud Run: `deploy/cloudrun/env.yaml`, see DEPLOY.md; already set for the site). Make sure it contains the site's address(es), with and without `www.` if both are used:

```
https://www.australiafreelancemarket.com.au,https://australiafreelancemarket.com.au
```

### Step 6: check
1. Open the site in a private window. The chat icon appears in the corner after the page has loaded.
2. Click **Accept** on the cookie bar: the icon moves back down.
3. Ask "What does it cost?": an answer with a "Source" link appears.
4. Ask "Find a copywriter": freelancer cards appear, and each opens the profile.
5. On a phone, the chat fills the screen, and the ✕ closes it.
6. In the "Find a freelancer" box, the AI search field is where the old field was, as wide as the box. Type `copywriter` and press Enter: the chat opens with freelancer cards.
7. Make the browser window narrow, and open the site on a phone: the field still fills the box, the "»" button stays visible, and the text is not cut off.

## Controlling the chat from your own code (optional)

```html
<button onclick="AFMWidget.open('How do I register as a freelancer?')">Ask about registration</button>
<script>
  window.addEventListener("afm:ready", () => console.log("chat ready"));
  // AFMWidget.open(question?)  AFMWidget.close()
</script>
```

## Removing it
Unpublish or delete the *AFM Chat* module (or remove the line from the template), and replace `<div class="afm-search"></div>` with the old search form. Nothing else on the site was changed.

## Problems

| What you see | Why / what to do |
|---|---|
| No icon at all | The script tag was stripped. Look for `widget.js` in the page source; redo Step 1. Also check that *Floating chat icon* is on in Widget Settings |
| The icon shows, but answers say "Sorry, I can't reach the assistant right now" | The site's address is missing from `CORS_ORIGINS`, the server is down (check `/health`), or CSP `connect-src` blocks it |
| Plain fonts | CSP `font-src` blocks the server |
| No AI search field | `<div class="afm-search"></div>` is missing or was stripped by TinyMCE (look for `afm-search` in the page source), Line 1 is missing, or *AI search field on the site* is off in Widget Settings |
| Old and new field both show | The old `<div id="nav-search">…</div>` block was not removed (Step 3) |
| The icon is hidden behind something | Something other than a cookie bar covers the corner. Choose *Bottom left* in Widget Settings |
