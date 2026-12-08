# MS Cloud 2.5.0 — change report

Base: MS Cloud v2.1 (supplied zip). Tested here: Python syntax, source contract tests, a FastAPI runtime smoke test (login, customers, saved password, gateways with several topics, 5-message retention, dashboards create/enable/disable/delete, admin credential change, logo validation, customer access denied on admin routes), upgrade of a v2.0 SQLite database, TypeScript check and `next build`.
NOT tested here: a real MQTT broker, real MS-900 hardware, and a visual check in a browser. Please test those on your PC.

| # | Request | What was done |
|---|---|---|
| 1 | Login logo, first-time credentials, bottom hint | Logo upload (About) or `public/logo.png`; hint removed; login ID remembered; keep-signed-in; banner if the first-run password is still in use |
| 2 | Light overview | One request / 20 s, paused in background tabs; other tabs load only when opened |
| 3 | Customer ID + last password | Shown in list; password hidden behind eye button, stored encrypted |
| 4 | Gateway settings | Single form for add and edit, grouped, optional fields collapsed, connect after save, cards |
| 5 | Several topics per customer | Chips; stored comma-separated in `gateways.base_topic`; subscribes to each `<topic>/#` |
| 6 | Live data by customer, 5 logs | Customer picker; topics with status; newest 5 messages per topic kept, rest auto-deleted; old history trimmed at startup |
| 7 | Dashboard enable/disable/delete + animation | New PATCH/DELETE API; 8 animated widget types bound to topics |
| 8 | Version 2.5.0 | Backend, frontend, README, tab title |
| 9 | Nicer interface | Refreshed layout, cards, login screens, mobile layout |
| 10 | About section | Company, tagline, logo, admin login ID and password |
| MS Client | Logo, unique login, dashboard only, status | Done; CPU status inferred from topic names (see README) |

Security notes: `/api/branding` is public (logo and company name only). The decryptable customer password is a convenience you asked for; protect `JWT_SECRET` and the database file, and keep the admin login strong.

## Online topic ID option (added)
- Gateway form: new optional field **Online topic ID** (chips, up to 5). Online status now comes only from messages on this topic.
- Empty = old behaviour (any gateway message keeps PLC online).
- Backend: new gateway columns `online_topic`, `last_online_at` (auto-added on existing SQLite DBs). Online topic outside the base topics is subscribed automatically. Changing the online topic resets the old online signal.
- Gateway card shows "Online status from: <topic>" and "Last online signal".
- Online topic payload check: payload `offline/off/false/0/stopped/disconnected/error...` (plain or JSON `state`/`status`/`online`/`value`) makes the PLC offline immediately; any other value keeps it online.
