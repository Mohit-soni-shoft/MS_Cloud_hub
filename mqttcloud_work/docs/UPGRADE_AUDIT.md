# Source Audit — MS Cloud v2.1

## Supplied source inspected

- Input archive: `MS_Cloud_v2.0_Mohit_Soni_Innovation.zip`
- Project root: `mqttcloud_work/`
- Supplied archive contains an existing Next.js 14 / React 18 / TypeScript frontend, FastAPI / SQLAlchemy backend, SQLite configuration, Paho MQTT worker, Windows `START.bat`, existing source-contract tests, documentation, and a nested v1.4 original-project archive.
- The supplied source is MS Cloud v2.0, not the MS-900 Industrial Gateway project. It was retained as the base; no unrelated application was generated.

## Existing functionality retained

- Existing Customer, User, Gateway, Tag and Dashboard models.
- Existing customer/gateway identifiers and SQLite tables.
- Existing JWT login, password hashing and MQTT credential encryption flow.
- Existing MQTT subscriber, auto-discovered topic/message tables and APIs.
- Existing customer scoping on gateway, topic, message and dashboard reads.
- Existing gateway/customer management workflows and `START.bat`.

## Changes made in v2.1

- Telemetry-freshness based PLC ONLINE/OFFLINE evaluation.
- Separate live display values, which do not overwrite historical readings.
- Configurable `PLC_DATA_TIMEOUT_SECONDS` (default 60 seconds).
- Admin overview includes PLC online/offline totals.
- Customer and admin MQTT topic views display PLC status and live value.
- Six selectable browser-persisted themes.

## Important pre-upgrade backup

`backup/MS_Cloud_v2.0_pre_v2.1_backup.zip` is a byte-for-byte copy of the supplied v2.0 archive. The archive did not contain a live SQLite database or `.env` file, so no customer database backup could be created from this upload. Back up the actual deployed database and `.env` on the target machine before starting v2.1.
