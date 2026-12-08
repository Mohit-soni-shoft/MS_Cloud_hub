# Database Migration Report — MS Cloud v2.1

- Existing SQLite database is not deleted or reset.
- Existing models and columns remain in place.
- SQLAlchemy `Base.metadata.create_all(engine)` creates the new tables if absent.
- New `mqtt_topics` table stores one latest-value row per gateway/topic and enforces a composite unique constraint on `(gateway_id, topic)`.
- New `mqtt_messages` table stores individual incoming messages with customer, gateway, topic, raw payload, QoS, retain flag and receive timestamp.
- Existing `tags` table remains for legacy mappings and previously configured dashboards. Incoming messages update a matching legacy row if one exists, but do not create new Tag rows.
- Customer deletion is now archive/deactivation. Gateway deletion removes only the selected gateway's messages, topic rows and legacy Tag rows.

## Operator precautions

1. Stop the backend and copy `industrial_cloud.db` before first v2.0 startup.
2. Preserve the original `.env` and especially the original `JWT_SECRET` so encrypted MQTT passwords remain decryptable.
3. Test the upgrade on a copy of the production database before using it with live data.
4. The additive table creation has no automatic destructive migration or data rewrite.


## v2.1 migration note

No database schema changes were required for the PLC freshness layer or theme selector. The timeout is configuration-only (`PLC_DATA_TIMEOUT_SECONDS=60`). Historical `mqtt_topics`, `mqtt_messages`, legacy Tag values and gateway `last_message_at` timestamps are not rewritten when a gateway goes offline. Theme preference is stored in browser local storage, not in SQLite.
