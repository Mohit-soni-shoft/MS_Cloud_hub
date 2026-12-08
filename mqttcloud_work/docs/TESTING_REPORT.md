# Testing Report — MS Cloud v2.1

## Checks executed for this delivery

- `python -m py_compile backend/app/main.py`: PASS.
- `python -m unittest discover -s backend/tests -v`: PASS, 6/6 tests.
- TypeScript/TSX syntax transpilation with the installed TypeScript compiler: PASS for admin page, customer portal, shared UI and layout. This is syntax validation, not a full type check.
- `npm run build` from `frontend`: BLOCKED, `next: not found` because `node_modules` is not installed; no production build result is claimed.
- Real MQTT broker / PLC hardware: not tested; no broker endpoint or device credentials were provided.
- Browser visual/mobile verification: not run in a real browser in this environment.

## Required target-PC verification

1. Back up `backend/industrial_cloud.db` and `backend/.env` before first startup.
2. Confirm the original `JWT_SECRET` is retained so existing encrypted MQTT passwords remain readable.
3. Install dependencies and run `START.bat`.
4. Run backend contract tests with `py -3.12 -m unittest discover -s tests -v` from `backend`.
5. Run `npm install` and `npm run build` from `frontend`.
6. Publish fresh numeric and boolean telemetry, wait longer than `PLC_DATA_TIMEOUT_SECONDS`, and verify only the live display becomes 0/false while the stored historical value and timestamp remain unchanged.
7. Verify customer A cannot access customer B gateway/topic/message endpoints.
8. Verify all six themes on mobile and desktop widths.

A successful source test is not evidence of a real broker, PLC, browser layout, or production deployment test.
