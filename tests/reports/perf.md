# Performance

Run on 2026-12-10T15:26:56.066Z against https://freelance-market-api.vercel.app (deployed server on Vercel in Tokyo, shared Supabase in Tokyo region, OpenAI).

## widget.js
| | |
|---|---|
| Size | 52.3 kB (18.1 kB gzipped) |
| Loaded with `async` | yes |
| test-host.html DOMContentLoaded, median of 5 | without widget 466 ms · with widget 462 ms |
| test-host.html load event, median of 5 | without widget 466 ms · with widget 481 ms |

## Answer time, 10 questions (POST /api/chat, end to end)
Average **3207 ms**, median 3146 ms, slowest 5326 ms; 10/10 answered with HTTP 200.

| Question | Outcome | Time |
|---|---|---|
| What does it cost? | answered | 5326 ms |
| How does an introduction work? | answered | 4282 ms |
| How do I register as a freelancer? | answered | 3267 ms |
| Find an IT programmer in Sydney | answered | 2919 ms |
| I need a copywriter | answered | 3352 ms |
| How does the star rating work? | answered | 3146 ms |
| Do freelancers pay again for follow-up projects? | answered | 2826 ms |
| Do you have accountants in Brisbane? | answered | 3071 ms |
| Where can I read the terms and conditions? | answered | 2898 ms |
| What is the weather in Paris tomorrow? | no_answer | 982 ms |
