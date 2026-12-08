# Industrial MQTT Cloud — MS Cloud 2.5.0

> **Render par publish karne ke liye `RENDER_DEPLOY_GUIDE.md` padho.**

**Company:** Mohit Soni Innovation  
**Admin portal:** MS Cloud (`http://localhost:3000`)  
**Customer portal:** MS Client (`http://localhost:3000/portal`)  
**Backend/API:** `http://127.0.0.1:8000`  
**API documentation:** `http://127.0.0.1:8000/docs`

This upgrade is based on the supplied `IndustrialMQTTCloud_Localhost_Upgrade_v1_4` source archive. It retains Next.js 14, React 18, TypeScript, FastAPI, SQLAlchemy, SQLite, JWT and Paho MQTT. It is a development release, not a certified industrial safety/control system.

## What's new in v2.5.0

**MS Cloud (admin)**
- Login: logo support (upload it once in **About**, or drop `frontend/public/logo.png`), the first-run password hint is gone, the login ID is remembered and "Keep me signed in" skips re-entry.
- Overview is light: one small request every 20 s, paused when the tab is hidden. Other screens load data only when opened.
- Customers: Customer ID, Login ID and the last password are visible (password behind an eye button, "Show all passwords" and copy buttons).
- Gateways: simpler form, one customer can have **several topics** (chips), connect-after-save, filter by customer.
- Live Data: choose a customer, see only their topics, status and the **last 5 messages per topic**. Older messages are deleted automatically (`MESSAGE_LOG_LIMIT`).
- Dashboards: Enable / Disable, Publish, **Delete**, edit, and animated widgets per topic: number, gauge, tank, progress bar, live trend, motor/fan, pipe flow, status lamp.
- About: company name, tagline, logo, admin login ID and password, version.
- Version is 2.5.0 everywhere.

**MS Client (customer)**
- New login screen with logo and live animated preview, optional "Keep me signed in".
- Shows the customer name, PLC online/offline per gateway, CPU chips (see note), and only the published dashboards (animated).

Notes
- The admin-visible password is stored **encrypted** (key derived from `JWT_SECRET`) in `users.password_enc`. Customers created before v2.5.0 show "Not stored" until you set their password once under Credentials. If a customer changes their own password, the stored copy is cleared.
- CPU chips are detected from topic names that contain `cpu1` to `cpu9` (for example `ms900/cpu2/enable`). A topic containing `enable` decides Enabled or Disabled. Adjust once the exact MS-900 topic names are confirmed.
- Existing databases upgrade automatically (new columns and the `app_settings` table are added; nothing is deleted except message history older than the newest 5 per topic).

## What changed in v2.1

- Added six selectable appearance themes (Light, Dark, Midnight Blue, Industrial Graphite, Ocean Teal and Professional White), persisted locally per browser.
- Added telemetry-based PLC ONLINE/OFFLINE state. Broker connection alone does not make a PLC online. The default freshness timeout is 60 seconds and is configurable with `PLC_DATA_TIMEOUT_SECONDS`.
- Live display values become numeric zero or boolean false when stale/offline; the stored last received value and timestamp remain unchanged for history.
- Added online/offline gateway counts to the admin overview and status fields to topic/gateway APIs.
- Rebranded the application as **MS Cloud** and **MS Client**, by Mohit Soni Innovation.
- Simplified MQTT gateway setup to customer, gateway name, host, port, username, password, client ID, base topic and optional TLS.
- MQTT topics are automatically discovered after a gateway subscribes to `<Base Topic>/#`. No manual Tag creation is needed for new incoming topics.
- Added `mqtt_topics` with a unique `(gateway_id, topic)` key. This allows the same topic text on separate gateways without creating duplicate topic definitions for one gateway.
- Added `mqtt_messages` history with raw payload, QoS, retain flag and receive timestamp. The Admin > MQTT Live Data page shows latest values and the latest 100 messages.
- MS Client shows automatically discovered data for the authenticated customer's own account. Existing published dashboards and legacy Tag mappings remain supported.
- Added gateway deletion that stops the worker and removes only that gateway's topic/message records and legacy mappings.
- Customer deletion is now a safe archive/deactivation operation. Customer, gateway and telemetry data are retained. Re-enabling the customer reactivates the account login; gateway connections remain disabled until explicitly reconnected.
- Added one-worker-per-gateway in-process start protection and restores gateways previously marked enabled when the backend starts.
- Existing SQLite tables are not reset. New tables are created additively by SQLAlchemy `create_all`.

## Install and run on Windows

1. Install **Python 3.12 x64** and **Node.js LTS**.
2. Extract this ZIP to a writable folder, for example `C:\MSCloud`.
3. Open `backend\.env` after the first run and set a unique long random `JWT_SECRET`. For shared-network use, also change the initial admin password and restrict `CORS_ORIGINS`.
4. Double-click `START.bat`. It creates the backend virtual environment, installs Python requirements, installs frontend packages if needed, then opens the backend and frontend consoles.
5. Keep both console windows open while using the application.
6. Open `http://localhost:3000` for MS Cloud or `http://localhost:3000/portal` for MS Client.

For a fresh database only, the existing initial admin defaults remain `admin` / `ChangeMe_123!`. Change this password immediately. Existing admin accounts are not overwritten by `.env` changes. Never use the default credentials on a shared or public network.

## Simple MQTT setup

1. Create the customer in **Customers**.
2. Open **Gateways** and select that customer.
3. Enter the MQTT **Host**, **Port**, **Username**, **Password**, **Client ID** and **Base Topic**. Leave Client ID blank to generate one automatically. Enable TLS if required by the broker.
4. Save the gateway, then use **Test** to check broker connectivity and **Connect** to start the subscriber.
5. The subscriber listens to `<Base Topic>/#`. When a message arrives, MS Cloud automatically discovers its exact topic and displays its latest value under **MQTT Live Data**. The raw message appears in the explorer.

The configured Base Topic must be a prefix of the actual topic published by the gateway. Example: Base Topic `ms-cloud/customer001/gateway001` subscribes to topics such as `ms-cloud/customer001/gateway001/data/temperature`.

**Important status distinction:** broker connected does not prove that PLC data is being published. The gateway's MQTT connection state and last-data-received timestamp/message count are shown separately.

## Existing database compatibility

- Keep the existing `industrial_cloud.db` file in the backend working directory.
- On first startup, the new MQTT tables are created additively. Existing customer, gateway, dashboard and Tag records are retained.
- Keep the original `JWT_SECRET` if the existing database contains encrypted MQTT passwords. Changing it changes the encryption key and previously stored MQTT passwords cannot be decrypted; re-enter those broker passwords if the old key is unavailable.
- Make a copy of the database and `.env` before upgrading. Do not copy a live SQLite database while the backend is writing to it; stop the backend first.

## v2.1 scope and known gaps

This is an incremental upgrade of the supplied v2.0 source archive, not a claim that every item in the larger requested specification is complete. Full alarm rules/acknowledgement, historical trend query/export, user-role matrix, centralized theme policy, per-point visualization editor, audit log, rate limiting, database backup/restore UI, and hardware-backed tests remain future work. Existing role values and legacy Tag/dashboard compatibility are retained.

## Tests

Run the dependency-free source contract tests:

```bat
cd backend
py -3.12 -m unittest discover -s tests -v
```

Python syntax validation:

```bat
py -3.12 -m py_compile app\main.py
```

Frontend production build (after dependencies install successfully):

```bat
cd frontend
npm install
npm run build
```

The backend source contract tests and Python syntax compile were run during packaging. The Next.js production build was attempted but could not start because frontend dependencies are not installed in this environment (`next: not found`). A full backend runtime/API test was not run because the Python runtime dependencies are not installed here. Real MQTT broker/hardware tests must be performed against your actual broker and gateway before production use.

## Rollback

1. Stop both server windows.
2. Copy the current upgraded database and `.env` aside for investigation.
3. Restore the original v1.4 project backup and the matching pre-upgrade SQLite database backup.
4. Start the restored v1.4 project. Do not run an old application against the upgraded database without a verified rollback copy.

## Security and operational limits

- Do not expose the development server directly to the public internet. Use a hardened deployment, HTTPS reverse proxy, firewall, secret management and production database plan before public deployment.
- MQTT passwords are encrypted in the database and are not returned by gateway listing APIs. Protect `.env` because it contains the encryption/JWT secret.
- Customer data endpoints apply customer scoping in the backend. Never rely only on frontend filtering.
- Message history currently has no configurable retention/rotation policy; monitor database growth and back it up.
- Multi-process/multi-worker deployments need a shared MQTT worker coordination mechanism. This build's duplicate-start protection is in-process.
- MQTT test checks broker connection only. It does not verify PLC correctness, tag semantics, or control safety.
- This dashboard is monitoring software only. Never use it as a PLC safety or control function.
