# ScholarScout: Plan

## Goal
A student types their admission number. An agent reads their record from MongoDB, searches the web for scholarships, checks each one against the student's record, and emails the student a list of candidates with match scores.

## Users
- **Primary:** engineering students in Tamil Nadu. The 15 students already in the database are the only ones who can be looked up.
- **Operator:** the project owner, who runs tests in dry-run mode and watches the Vercel logs.

## Features
1. **Lookup page.** One input for the admission number and one button. The page and the email are in English only.
2. **Student record read.** Find one document in `scholarscout.students` by `admission_no`. Read only; the collection is never created, seeded or modified.
3. **Search.** Build queries from the student's profile (course, department, category, income band, gender, state, special flags) and search with Tavily. Search is open web. There is no domain allowlist, and the LLM judges how trustworthy each site looks.
4. **Rule check.** For each candidate scholarship, the LLM receives the student record and the page text and returns:
   - a verdict and a match score or confidence level
   - a reason that quotes the rule from the page and names the record field it was checked against
   - the deadline, if one is found
   - the source URL
5. **Deadline handling.** Skip scholarships with a clearly passed deadline. If no deadline is found, keep the scholarship and mark it "deadline not found".
6. **Email.** Send the student an email listing every candidate with its score, reason, deadline and source link, including uncertain ones. The email goes to the address stored in MongoDB, never to an address typed on the page.
7. **Progress display.** The page streams progress while the agent runs (reading record, searching, checking, emailing).
8. **Dry run.** When `SEND_EMAILS` is off (the default), run everything except the SMTP send. Show the full email on the page (recipient, subject, body) labelled "dry run, not sent".

## Data
**Database:** MongoDB Atlas, database `scholarscout`, collection `students` (15 documents, already loaded).

**Fields:** `admission_no`, `name`, `email`, `course`, `department`, `year`, `cgpa`, `class12_percentile`, `family_income`, `category`, `state`, `gender`, `first_graduate`, `govt_school`, `disability`, `orphan_or_lost_parent`, `hostel`.

**Keys (in `.env.local`; also set in Vercel):**
| Variable | Use |
|---|---|
| `MONGODB_URI` | Atlas connection |
| `TAVILY_API_KEY` | Web search |
| `GROQ_API_KEY` | Main LLM |
| `NVIDIA_API_KEY` | Backup LLM |
| `GMAIL_ADDRESS` | SMTP sender |
| `GMAIL_APP_PASSWORD` | SMTP password |
| `SEND_EMAILS` | Real sending on or off (off by default) |

## Decisions made
| Topic | Decision |
|---|---|
| Framework and hosting | Next.js on Vercel serverless, free (Hobby) plan |
| Main LLM | Groq `openai/gpt-oss-120b` |
| Backup LLM | NVIDIA; retry the same step there if Groq errors or times out |
| Database | MongoDB Atlas |
| Search | Tavily |
| Email | Gmail SMTP, dry run by default |
| Identity | An admission number alone is not proof of identity, so results go **by email only** to the address on file. The screen shows a generic confirmation. |
| Sources | Open web search; the LLM judges trustworthiness |
| Rule checking | The LLM decides, using the full record and the page text |
| Uncertain matches | Include everything with a score or confidence level and let the student decide |
| Run time | One request that streams progress, with a hard cap on searches and LLM calls to stay inside the Hobby time limit |
| Dry run | Show the full email preview and label it "dry run, not sent", but only to the operator (`OPERATOR_KEY`). Everyone else sees a generic message |
| Scope | All scholarship types (central, Tamil Nadu state, private, corporate); skip clearly passed deadlines |
| Unknown admission number | Changed after review: every case (unknown number, bad record, cooldown, sent) shows the same generic message, so the page never confirms which numbers exist |
| No matches | Still send a short email saying nothing matched today |
| Rate limiting | Added after code review: one run per student every `COOLDOWN_MINUTES` (default 10) and a global `DAILY_RUN_CAP` (default 50), kept in a separate `rate_limits` collection |
| Language | English only |

## Risks to guard against
- **Fake or outdated scholarships.** Open-web search raises this risk. Every result must carry a source link and a deadline status, and the email should say that students must verify on the official site before applying.
- **Prompt injection from web pages.** Page text is treated as data. The LLM only returns structured results. Code composes and sends the email, and the recipient is always the stored address.
- **Wrong LLM verdicts.** Because the LLM decides eligibility, each reason must quote the rule and name the record field so mistakes are easy to spot.
- **Email limits.** Gmail SMTP has daily sending limits, so this is only suitable for a small pilot.

## Open questions
1. **Hobby plan timeout.** The exact maximum function duration on the free plan needs checking in the Vercel docs. It decides the search and LLM caps.
2. **Tavily failure.** If search fails with an error, should the app stop with "try again later" and send no email? Not yet decided.
3. **Both LLMs fail.** Suggested: show "try again later" and send no email. Not yet confirmed.
4. **Unknown-number message.** Showing "couldn't find that number" confirms which admission numbers exist, which weakens the email-only privacy rule. Accept this for the pilot, or use the same generic message for every case?
5. **Field formats.** Units and values for `family_income` (annual rupees?), `category` (OC/BC/MBC/SC/ST?), `cgpa` scale, and whether the flags are booleans. These need confirming before the prompts are written.
6. **Repeat runs.** There is no memory of past runs, so the same student can get repeated emails. This is acceptable only because rate limiting is out of scope.
7. **Email design.** Sender display name, subject line, and how scores are shown (percentage, or High/Medium/Low).

## Out of scope
- Per-IP limits (per-student cooldown and a daily cap are in scope; see Decisions)
- Login, one-time codes or any identity verification
- Creating, seeding or editing student data in MongoDB
- Tamil or any non-English language
- Domain allowlists or a curated scholarship database
- Saving run history, caching results or scheduled re-runs
- Automatically applying to scholarships
- Admin dashboard, analytics or a student sign-up flow
- Sending from any address other than the configured Gmail account

## Changes after code review (commit following e3eb896)
- Operator-only dry-run preview; generic messages for all outcomes.
- Cooldown per student and a daily cap, stored in `scholarscout.rate_limits` (never in `students`).
- One 40s hard deadline for search and LLM calls, partial results when time runs out, and a clear message if the stream ends early.
- Suspicious sites are dropped; other LLM text is stripped of links, length-capped and shown with the source domain.
- One failed page or search no longer discards the rest. LLM calls retry once on 429/5xx, and retry without JSON mode if a model rejects it.
- Only eligibility fields go to the LLM (no name, admission number or email). Search queries leave out exact income, disability and orphan status.
- Flags and numbers are normalised (`Yes`, `1`, `TRUE`, `2,50,000`). **Still to confirm against the real data.**
- Dates use India time and text deadlines with a full date are checked.
- Added tests (vitest), ESLint, GitHub Actions CI. Dependencies upgraded for audit advisories.

## Changes after code review, round 2
- Cooldown is keyed on the admission number stored in the record, so "123", "0123" and "00123" share one cooldown.
- Operator key: wrong guesses are counted and throttled (10 an hour, global). In real-send mode operators obey the cooldown and daily cap; only dry run skips them.
- Students always get the same instant answer for every admission number; the work runs after the response (`after()`), so neither text nor timing shows which numbers exist. Only operators see live progress. Note: `after()` is best-effort and stops at `maxDuration`.
- A failed run gives its daily-cap slot back. Still open: an attacker can use the daily cap up; a per-IP limit (for example Vercel Firewall rate limiting) is the real fix and is out of scope here.
- Site trust ("official") is decided in code from the domain (.gov.in, .nic.in, .ac.in, .edu.in, .gov, .edu). The LLM can only drop a site as suspicious.
- Month-only deadlines ("March 2025") count until the end of the month. Empty flag values are unknown, not false. "2.5 lakh" is read as 250000.
- Bare domains are stripped from LLM text. Email send is capped at 15s; the work budget is 35s. The run is marked complete before sending, so a killed function cannot cause a duplicate email.
- Removed `@types/nodemailer` (nodemailer ships its own types); CI token is read-only.
