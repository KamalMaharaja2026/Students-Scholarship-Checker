# ScholarScout

A student enters an admission number. An agent reads the record from MongoDB, searches the web (Tavily) for scholarships, has an LLM check each one against the record, and emails the list to the address on file. See `plan.md` for the full design.

## Setup
```
cp .env.example .env.local   # fill in the keys
npm install
npm run dev
```
`SEND_EMAILS` is off by default: the page shows the full email labelled "dry run, not sent". Set `SEND_EMAILS=true` to send for real.

## Layout
- `app/page.tsx` lookup page with streamed progress
- `app/api/check/route.ts` streaming endpoint (NDJSON)
- `lib/agent.ts` the pipeline and its caps (3 searches, 8 checks, time budget)
- `lib/db.ts` read-only MongoDB lookup; `lib/search.ts` Tavily; `lib/llm.ts` Groq with NVIDIA fallback; `lib/email.ts` email composition and Gmail SMTP

## Checks
```
npm run lint && npm run typecheck && npm test && npm run build
```
## Extra settings
`OPERATOR_KEY` (shows the dry-run email on the page when typed in the Operator box), `COOLDOWN_MINUTES`, `DAILY_RUN_CAP`. See `.env.example`.
