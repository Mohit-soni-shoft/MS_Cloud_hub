# Feature Implementation Report — MS Cloud v2.1

| Feature | Status | Notes |
|---|---|---|
| Existing v2.0 project and stack retained | Implemented | Changes are additive to supplied source |
| Six browser-persisted themes | Implemented | Light, Dark, Midnight Blue, Industrial Graphite, Ocean Teal, Professional White |
| PLC ONLINE/OFFLINE based on telemetry freshness | Implemented | Broker state remains separate; configurable timeout |
| Offline live value layer | Implemented | Numeric values show 0 and booleans show false; stored history remains unchanged |
| Actual last received timestamp | Preserved | Existing timestamp is retained and returned by APIs |
| Customer topic isolation | Preserved | Existing backend customer scoping remains in place |
| Automatic MQTT topic discovery and raw message history | Preserved | Existing v2.0 behavior |
| Full alarm engine and acknowledgement workflow | Not implemented | Requires new alarm/rule persistence and lifecycle APIs |
| Historical trend range query and CSV/XLSX export | Not implemented | Existing raw message history remains |
| Full six-theme admin policy / forced customer theme | Not implemented | Theme choice currently persists per browser |
| Full RBAC role matrix and audit log | Not implemented | Existing admin/customer roles retained |
| Drag/drop and per-field visualization editor | Not implemented | Existing dashboard designer retained |
| Backup/restore interface and migration framework | Not implemented | Additive SQLAlchemy create_all migration remains |
