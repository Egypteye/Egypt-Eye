# Google Calendar integration: investigation and plan

Status: **designed, not built.** A working connection needs a Google Cloud OAuth client that only the company's Google account owner can create. Screens that cannot connect would be fake functionality, so nothing user-facing was added.

## What Google offers (Calendar API v3)

- **Auth**: OAuth 2.0 with a refresh token. A read-only scope (`calendar.readonly`, or the narrower `calendar.events.readonly`) is enough for the first goal. These are "sensitive" scopes. While the Google Cloud app is in **Testing** status, refresh tokens expire after 7 days and only 100 listed test users can connect. For permanent use the app must be published and, for sensitive scopes, verified by Google.
- **Reading events**: `events.list` per calendar, paged. `singleEvents=true` expands recurring events into single occurrences, so each occurrence can be matched to one booking day. Without it, a recurring event comes back once with a rule, which the CRM cannot place on days.
- **Incremental sync**: after one full read, Google returns a `nextSyncToken`; later calls with `syncToken` return only what changed (including cancelled events). If Google answers HTTP 410, the token is void and a full read must be redone. A sync token cannot be combined with several filters (such as `privateExtendedProperty`).
- **Push notifications (webhooks)**: need a public HTTPS endpoint with a valid certificate and channels that expire and must be renewed. Not needed at first; a button or a periodic read is simpler and safer.
- **Identity of an event**: the event `id` is per calendar; `iCalUID` is shared across copies of the same event. Store both, plus `etag`/`updated`, so a changed event is noticed and an unchanged one is skipped.
- **Time zones**: events carry a `dateTime` with offset or an all-day `date`. The CRM works in Africa/Cairo and stores service dates as plain dates; all-day events map straight to a date, timed events are converted to Cairo before the date and pickup time are taken.
- **Multiple calendars**: `calendarList.list` shows every calendar the account can read; the Admin chooses which one is the company calendar. Only that one is read.
- **Writing back**: possible (`events.insert/patch`) but needs a read-write scope and brings conflict handling. Not part of the first goal.

## Recommended design (read-only import, CRM stays the source of truth)

1. **Admin connects** the company Google account (Admin only, stored server-side; the browser never sees a token).
2. **Admin picks the company calendar** from the list.
3. **Preview before import**: the app reads events for a chosen date range and shows a table: event title, date, time, and the best match in the CRM. Nothing is saved yet.
4. **Matching** to existing bookings, in this order: (a) the booking reference in the title or description (`EE-0123`); (b) same service date plus customer name or phone found in the title/description; (c) otherwise "no match".
5. **Admin decides per event** (batch buttons for the clear cases): link to the matched booking, import as a new item, or skip. A Google event is never assumed to be a confirmed booking.
6. **Unmatched events are imported safely**: as a Google-sourced calendar entry (not a booking), clearly labelled "From Google", so no unconfirmed inquiry appears as a confirmed service. Turning one into a booking is a manual step through the normal booking form.
7. **Metadata stored** per linked or imported event: calendar id, event id, iCalUID, etag, updated, last seen, and the link to the booking or entry. A unique constraint on (calendar id, event id) prevents duplicates; an event already linked is updated, never inserted again.
8. **Google events are never changed** by the CRM in this phase.
9. **Errors shown plainly**: expired or revoked access shows a "Reconnect" button; a 410 triggers a full re-read; a quota error says to retry later; a failed event is listed with its reason and does not stop the others.
10. **Later, if wanted**: one-way CRM to Google for confirmed bookings only (using `extendedProperties.private` to carry the booking ref), after the import has proved itself. Unrestricted two-way sync is deliberately not planned: two writers on one record is how duplicates and lost edits happen.

## Limits to know

- Recurring events need `singleEvents` and a bounded date window (a few months at a time); very long recurrences are not imported open-endedly.
- Edits made in Google after linking do not rewrite the booking; the preview shows "changed in Google" and the Admin chooses.
- Refresh tokens in Testing status expire in 7 days: the app must be published (and verified) before this is dependable.
- Matching by text is a suggestion, never an automatic merge.

## What the owner needs to provide

1. A Google Cloud project with the **Calendar API** enabled.
2. An **OAuth client** (web application) with the redirect URL of the app (preview and, later, production).
3. The OAuth consent screen set up for the company domain (internal use) or published.
4. The client id and secret entered as server environment variables (never in chat or in the repository), which the assistant can request through the secure credential form.
5. Which Google calendar holds company work, and whether titles contain the booking reference.

## Database addition when built (additive only)

A table for linked Google events (calendar id, event id, iCalUID, etag, updated, booking id or imported-entry id, state, last seen), Admin-only by row-level security, with a unique index on (calendar id, event id). No existing table is changed.
