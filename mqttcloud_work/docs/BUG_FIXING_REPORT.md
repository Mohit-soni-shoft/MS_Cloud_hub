# Bug Fixing Report — MS Cloud v2.1

## Confirmed issues in the supplied v1.4 source

1. MQTT callback only updated a pre-created `Tag` row. A topic not manually mapped was silently ignored, so Admin could not inspect arbitrary incoming MQTT data.
2. There was no raw MQTT message history or explorer API.
3. The `Tag.topic` column was globally unique, which was not suitable as a topic identity across separate gateways.
4. Gateway deletion endpoint was missing.
5. Gateway worker start protection was a plain dictionary check and did not protect the interval while a worker was being started.
6. Customer deletion physically deleted the customer and associated account/mapping data rather than offering a safe archive.
7. UI wording and product identity were generic and still exposed a manual Tag workflow.

## Changes made

- Added separate `mqtt_topics` and `mqtt_messages` tables. Topic uniqueness is scoped to `(gateway_id, topic)`.
- MQTT callback now discovers topics automatically, updates latest values and quality, increments per-topic and per-gateway counters, and stores raw payload/QoS/retain/time.
- Added a lock and in-progress worker set to prevent duplicate starts within one backend process.
- Added worker restoration for gateways marked enabled when backend starts.
- Added gateway DELETE endpoint that stops its MQTT worker and deletes only the selected gateway's own topic/message/legacy mapping records.
- Changed customer DELETE to archive/deactivate and retain related data. Status re-enable reactivates the customer account.
- Added admin MQTT topic/message display and customer-specific live topic display.

## Known remaining issues

- No multi-process MQTT worker coordination.
- No configurable MQTT message retention/rotation yet.
- Legacy Tag endpoints and dashboard widget model remain for backward compatibility; new live topic discovery does not require Tag creation.
- The existing default admin credentials remain for fresh local installs and must be changed before shared-network use.


## v2.1 fixes

- PLC state is now computed from the age of the last telemetry message, rather than treating a connected MQTT broker as proof that the PLC is online.
- MQTT topic responses expose `plc_status` and a separate `live_value`; stale/offline numeric and boolean values are shown as zero/false without modifying the stored last reading.
- The configured telemetry freshness threshold is `PLC_DATA_TIMEOUT_SECONDS` (default 60 seconds).
- Customer portal displays the backend-provided last dashboard refresh time and the topic PLC status.
- Theme selector now offers six named themes and persists the selection in browser local storage.
