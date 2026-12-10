# Performance

Run on 2026-12-10T14:18:53.089Z against http://localhost:3001 (local server, shared Supabase in Tokyo region, OpenAI).

## widget.js
| | |
|---|---|
| Size | 52.3 kB (18.1 kB gzipped) |
| Loaded with `async` | yes |
| test-host.html DOMContentLoaded, median of 5 | without widget 397 ms · with widget 360 ms |
| test-host.html load event, median of 5 | without widget 397 ms · with widget 360 ms |

## Answer time, 10 questions (POST /api/chat, end to end)
Average **6188 ms**, median 6747 ms, slowest 7894 ms; 10/10 answered with HTTP 200.

| Question | Outcome | Time |
|---|---|---|
| What does it cost? | answered | 7894 ms |
| How does an introduction work? | answered | 6795 ms |
| How do I register as a freelancer? | answered | 6747 ms |
| Find an IT programmer in Sydney | answered | 5393 ms |
| I need a copywriter | answered | 6870 ms |
| How does the star rating work? | answered | 6270 ms |
| Do freelancers pay again for follow-up projects? | answered | 7244 ms |
| Do you have accountants in Brisbane? | answered | 6415 ms |
| Where can I read the terms and conditions? | answered | 5636 ms |
| What is the weather in Paris tomorrow? | no_answer | 2611 ms |
