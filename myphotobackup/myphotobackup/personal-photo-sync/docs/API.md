# Protocol

The Windows app serves `http://<PC address>:8905/api/v1` to the local network. JSON unless noted.

| Request | Purpose |
|---|---|
| `GET /health` | `status`, `service`, `id` (stays the same for this PC) and `addresses` |
| `POST /pairing/claim` | `session`, `secret`, `device_name`, `platform`, `client_uuid` → `claim_token`, `verification_code` |
| `POST /pairing/status` | `session`, `claim_token` → `status`, and `access_token` once approved |

The rest need `Authorization: Bearer <access_token>`.

| Request | Purpose |
|---|---|
| `GET /device` | This phone's record |
| `DELETE /device/token` | Unpair |
| `GET /device/manifest` | Files and bytes per year on the PC |
| `GET /device/files?name&size&taken` | `{"exists": true}` if that file is already stored |
| `PUT /device/files?name&size&taken&video` | The file as the raw body |

`taken` is `YYYY-MM-DD HH:MM:SS` in the phone's time zone, or empty. A code works once and lasts five
minutes. 401 means pair again; 507 means the PC's drive is full.

Data is kept in the app's user data folder: `library/settings.json`, `devices.json` and `files.jsonl`.
