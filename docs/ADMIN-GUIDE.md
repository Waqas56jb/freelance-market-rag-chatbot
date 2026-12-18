# Admin guide

The admin panel is where you see what visitors ask, keep the assistant's knowledge up to date, and change how it talks and looks.

**Address:** the admin's Vercel address (currently `https://freelance-market-admin-lac.vercel.app`).
**Sign in** with the admin e-mail and password. You stay signed in for up to 12 hours, or until you close the browser tab. **Sign out** is in the menu at the top right.
After 10 wrong passwords, sign-in is blocked for 15 minutes.

The market switch at the top shows **Australia**. Germany and New Zealand are planned for Phase 2.

---

## Overview

### Dashboard
- **Four numbers**: conversations (last 14 days), questions answered, rated helpful, and the AI cost this month. When the assistant asks a question back (e.g. the visitor wrote only "help"), that conversation counts as **Clarifying**: not as answered and not as "No answer". The note under "questions answered" shows how many there were.
- **Conversations per day**: a bar chart.
- **Needs an answer**: questions the assistant could not answer. These are the best hints for new FAQ entries.
- **Knowledge base**: pages indexed, the last crawl and the next planned crawl.
- **Latest conversations**: click one to read it.

### Conversations
Every chat with a visitor.
- **Search** finds words in visitors' questions.
- **Filters**: result (Answered / Clarifying / No answer), rating (Helpful / Not helpful / No rating) and period (last 14 days, last 30 days, this month, all time).
- **Click a row** to read the whole chat: each answer shows the page it came from, the freelancers it suggested, and the visitor's rating.
- **Export CSV** downloads the filtered list. It opens in Excel.

Visitors are not identified. A conversation shows only the time, the device type and what was written.

**What counts as one conversation.** The widget remembers the visitor's chat in their browser, so reloading the page or coming back later shows the same chat and the same conversation continues here. A new conversation starts when the visitor clicks **New chat** in the widget header, or after 24 hours without a message.

### Analytics
- **Top questions**: grouped by the page that answered them.
- **Unanswered questions**: what visitors asked that the website does not answer. Add the answer to the website (e.g. a new FAQ), then re-sync that page in the Knowledge base.
- Messages per conversation, busiest time of day (Sydney time), and how many answers suggested freelancers.

### Feedback
- Thumbs up / down counts for the last 14 days.
- **Answers rated not helpful**: read the question and the answer. The usual fixes:
  - the website page is wrong or unclear → fix it on the website, then **Re-sync** it in the Knowledge base;
  - the answer is right but badly worded → change **Prompt and tone**.

  Then click **Mark reviewed**, and it leaves the list.

---

## Content

### Knowledge base
All website pages the assistant answers from. Each page has a type, and the assistant prefers some types when it searches:

| Type | Website pages | Used for |
|---|---|---|
| FAQ | `/faq/…` | questions about the service (preferred) |
| Terms | `/tac/…` | fees, rules (preferred) |
| Page | about, benefits and other main pages | company questions (preferred) |
| Info | `/r/…`, `/bo/…` | information pages |
| Category | `/c/…` | the freelancer categories and their links |
| Profile | `/fl/…` | freelancer cards (name, category, place, rate, stars, skills; never birth year, gender or contact details) |
| Testimonial | `/ref/…` | client reviews |
| News | `/nl/…` | news articles (used less) |
| Document | `/d/…`, `/dx/…` | document templates (used less) |
- **Search and filter** by type and status.
- **Status:**
  - *Synced*: up to date.
  - *Changed*: the text changed on the website and was read again in the last crawl.
  - *Excluded*: you switched it off; it is never used in answers.
  - *Removed*: gone from the website, now blocked by robots.txt or the skip list, an old copy of a page under another spelling of its address, or a page with no text of its own (e.g. a newsletter sub-page with only the footer). It is no longer used in answers.
- **Add a page**: paste a full address from the website (other websites are refused). It is read and usable within seconds.
- **Re-sync** (on a page): reads that one page again now. Use it after editing the page on the website.
- **Exclude / Include**: take a page out of the answers without deleting it, or put it back.
- **Re-sync all**: starts a full crawl in the background. The crawler reads about 820 pages and waits 1 second between pages, so a full crawl takes **about 16 minutes** (in 5 slices on Vercel). You can keep working; the list updates afterwards.
- **Bulk import** (developer task, not in the panel): a website-content export (Apify Website Content Crawler JSON) can be loaded with `node scripts/import-dataset.js data/<file>.json` in the `server` folder (`--dry-run` first shows what would change). It follows the same rules as the crawler: skips search and error pages, removes duplicates and repeated page text, keeps the address without `?…`, and only re-embeds pages whose text changed. The export file stays in `server/data/`, which is never deployed or committed.

### Crawl settings
- **Schedule**: Daily, Weekly (Mondays) or Manual only, and the start time (Sydney time). "Next run" shows when it will happen.
  - **On the current hosting (Vercel free plan) the start time is not used**: scheduled crawls run once a day at about **1–2 am Sydney time** (15:00 UTC). Daily, Weekly and Manual only still apply. A paid plan makes the start time work (DEPLOY.md).
- **Start URL**: where reading starts. It must be on the website.
- **Include paths** / **Skip paths**: which parts of the website are read, e.g. include `/faq`, skip `/login`. Paths the website's robots.txt blocks (e.g. `/portrait/`, `/worksample/`, `/gmp/`) are always skipped.
- **Follow robots.txt** and **Leave out birth year and gender** are always on and cannot be switched off.
- **Crawl history**: every run with pages read, new, updated, removed and failed.

---

## Assistant

### Prompt and tone
- **Instructions for the assistant**: the text sent to the AI model before every conversation. Write plainly: who it is, what it should help with, what it must not do. The safety rules (website content only, no personal data, no made-up freelancers) and the way it works are added by the system and cannot be removed here.
- **How the assistant works**: it chats normally (greetings, "who are you", "what can you do" need no search), searches the website pages for questions about the service, and searches the freelancer list when someone looks for help. It remembers the last 20 messages of the chat, so "cheaper one?" or "and in Melbourne?" work. For vague messages it asks one short question back. It answers in the visitor's language (also Urdu and Roman Urdu). Requests for other countries get a note that this site covers Australia. The "Not found" message is used only for real questions about the service that the website does not answer.
- **Tone**: Friendly and plain, Professional, or Short and direct. **Answer length**: Short or Medium.
- **"Not found" message**: shown when the website has no answer. Keep the support e-mail and phone in it.
- **Show source links** and **Suggest freelancers** switches.
- **Try it**: ask a question with your *unsaved* text, to see the effect before saving. Nothing is stored.
- **Save** applies the change to the live chat at once.

### Model and cost
- **Answer model**: the AI model used for answers. The default, `gpt-4o-mini`, costs about $0.001 per conversation (measured on the live site: $0.0011, about $1 per 1,000 conversations). A bigger model gives slightly better wording at 10–20 times the cost.
- **Creativity** (temperature): lower is more predictable. Keep it at 0.2.
- **Longest answer** in tokens (400 is about 300 words).
- **Monthly budget (USD)**: when it is reached, the chat answers "The assistant is taking a short break…" with the support contact, and makes no AI calls until the next month. From **80%** of the budget, a yellow warning shows at the top of every admin page; at 100% it turns red ("The monthly AI budget is used up"). No e-mail is sent. The month is counted in UTC.
- **Cost per day** and **Use by model**: real costs from the AI provider's token counts.
- The API key is shown masked and can only be changed on the server (see DEPLOY.md).

### Widget settings
- **Texts**: assistant name, greeting, and the popular questions shown as buttons under the greeting. The chat opens straight in the conversation (there is no cover page any more, the client asked for none), so the preview shows the chat as a visitor first sees it.
- **Colours**: header and buttons.
- **Chat icon position**: bottom right or bottom left.
- **Floating chat icon** and **AI search field on the site** switches. The floating button reads "AI Assistant – How can I help you?" (fixed text; its colour follows **Button color**). The **Assistant name** (default "AI assistant") is shown at the top of the chat, the **Greeting in the chat** is its first message. The notice under the input ("Your questions are used to improve our agent. AI answers can be wrong. Check the linked pages.") is fixed in the widget.
- **Search field text**: the grey text in the AI search field (default "Ask our AI assistant or search for a freelancer"), and a **short text** for fields narrower than 260 px, e.g. on phones and in narrow side columns (default "Ask our AI assistant"). When the long text does not fit the field completely, the short one is shown.
- **Embed code**: Line 1 (chat icon, once on every page) and Line 2 (the AI search field, in the "Find a freelancer" box). See EMBED.md.

Changes reach new visitors within about 20 seconds (at most a minute). Visitors who already have the page open see them after reloading.

---

## Good habits
- Once a week: read **Feedback** and **Analytics → Unanswered questions**, and add missing answers to the website.
- After changing a page on the website: **Re-sync** it, or wait for the next scheduled crawl.
- Use **Try it** before saving prompt changes.
- Glance at **Model and cost** once a month.
