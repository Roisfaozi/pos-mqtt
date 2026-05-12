# POS MQTT Command Service

Backend service untuk POS command bus berbasis `TypeScript + Bun` yang menghubungkan sistem POS pusat dengan POS Agent lokal melalui MQTT.

Service ini menangani:

- enrollment/bootstrap POS Agent
- generate MQTT bootstrap credentials dan topic
- publish command ke agent
- subscribe ACK, RESULT, dan presence dari agent
- simpan status command ke PostgreSQL
- sediakan REST API JSON untuk admin/backend integration

## Ringkasan

Flow utama:

`Enrollment token -> Agent enroll -> MQTT bootstrap -> Publish command -> Receive ACK -> Receive RESULT -> Update status`

Command yang didukung saat ini:

- `drawer/open`
- `printer/print`

Status command yang didukung:

- `pending`
- `failed_to_send`
- `sent`
- `accepted`
- `rejected`
- `succeeded`
- `failed`

## Stack

- Runtime: `Bun`
- Language: `TypeScript`
- HTTP server: `Bun.serve`
- MQTT client: `mqtt` / MQTT.js
- Database: `PostgreSQL`
- DB driver: `pg`
- Broker MQTT: `Eclipse Mosquitto`
- Container orchestration: `Docker Compose`

## Struktur Project

```text
backend/
├── package.json
├── tsconfig.json
├── Dockerfile
├── docker-compose.yml
├── .env
├── .env.example
├── mosquitto/
│   └── mosquitto.conf
├── migrations/
│   ├── 001_create_pos_agents.sql
│   ├── 002_create_pos_agent_enrollment_tokens.sql
│   ├── 003_create_pos_agent_commands.sql
│   ├── 004_alter_pos_agent_commands_for_mqtt_normalization.sql
│   └── 005_drop_legacy_type_column_from_pos_agent_commands.sql
└── src/
    ├── index.ts
    ├── config.ts
    ├── db.ts
    ├── db-migrate.ts
    ├── mqtt/
    │   ├── client.ts
    │   ├── topics.ts
    │   ├── publisher.ts
    │   └── subscriber.ts
    ├── modules/
    │   ├── pos-agent/
    │   │   ├── types.ts
    │   │   ├── repository.ts
    │   │   ├── service.ts
    │   │   └── http.ts
    │   └── pos-command/
    │       ├── types.ts
    │       ├── repository.ts
    │       ├── service.ts
    │       └── http.ts
    ├── middleware/
    │   └── api-key.ts
    └── shared/
        ├── json.ts
        ├── errors.ts
        └── id.ts
```

## Arsitektur Singkat

Komponen utama:

- `backend`: menerima REST API, publish MQTT, subscribe ACK/RESULT/presence, update database
- `postgres`: menyimpan agent, token enrollment, dan command
- `mosquitto`: broker MQTT untuk komunikasi backend dan POS Agent
- `pos agent`: aplikasi yang berjalan di device kasir, subscribe command, kirim ACK dan RESULT

Topic MQTT:

- backend publish command:
  - `pos/v1/agents/{agent_id}/commands`
- agent publish ACK:
  - `pos/v1/agents/{agent_id}/command-acks`
- agent publish RESULT:
  - `pos/v1/agents/{agent_id}/command-results`
- agent publish presence:
  - `pos/v1/agents/{agent_id}/presence`

Backend subscribe ke:

- `pos/v1/agents/+/command-acks`
- `pos/v1/agents/+/command-results`
- `pos/v1/agents/+/presence`

Agent subscribe ke:

- `pos/v1/agents/{agent_id}/commands`

Normalisasi command ke MQTT:

- `drawer/open -> type: "drawer", payload.action: "open"`
- `printer/print -> type: "printer", payload.action: "print"`

## Prasyarat

Untuk local development tanpa Docker:

- `Bun` versi modern
- `PostgreSQL`
- `Mosquitto` atau broker MQTT lain yang kompatibel

Untuk cara termudah, gunakan Docker Compose.

## Environment Variables

Contoh file tersedia di [`.env.example`](/home/user/Documents/sentuh/Sentuh-project/node-api-termal/backend/.env.example).

Default development:

```env
APP_PORT=3000
APP_ENV=local
APP_API_KEY=dev-api-key

DB_HOST=postgres
DB_PORT=5432
DB_USER=postgres
DB_PASSWORD=postgres
DB_NAME=pos_mqtt
DB_SSL=false

MQTT_ENABLED=true
MQTT_BROKER=tcp://mosquitto:1883
MQTT_PUBLIC_BROKER=tcp://localhost:1883
MQTT_CLIENT_ID=pos-backend
MQTT_USERNAME=
MQTT_PASSWORD=
MQTT_QOS=1
MQTT_TOPIC_PREFIX=pos/v1

MQTT_AGENT_USERNAME=pos_agent
MQTT_AGENT_PASSWORD=pos_agent_password

ENROLLMENT_TOKEN_TTL_HOURS=168
```

Penjelasan env penting:

- `APP_PORT`: port HTTP backend
- `APP_ENV`: mode environment, misalnya `local`, `staging`, `production`
- `APP_API_KEY`: API key sederhana untuk admin API
- `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`: koneksi PostgreSQL
- `DB_SSL`: aktifkan SSL DB jika perlu
- `MQTT_ENABLED`: aktif/nonaktif integrasi MQTT
- `MQTT_BROKER`: broker internal yang dipakai backend
- `MQTT_PUBLIC_BROKER`: broker URL yang dikirim ke agent saat enroll
- `MQTT_CLIENT_ID`: client ID MQTT untuk backend
- `MQTT_USERNAME`, `MQTT_PASSWORD`: kredensial backend ke broker bila broker mengharuskannya
- `MQTT_QOS`: QoS publish/subscribe
- `MQTT_TOPIC_PREFIX`: prefix topic MQTT
- `MQTT_AGENT_USERNAME`, `MQTT_AGENT_PASSWORD`: bootstrap credential global agent untuk development
- `ENROLLMENT_TOKEN_TTL_HOURS`: TTL default enrollment token

## Menjalankan Dengan Docker

Cara paling mudah:

```bash
cd /home/user/Documents/sentuh/Sentuh-project/node-api-termal/backend
docker compose up --build
```

Service yang akan naik pada konfigurasi repo saat ini:

- `backend` pada host port `3001`
- `postgres` pada host port `5433`
- `mosquitto` pada host port `1883`

Port host `3001` dan `5433` dipakai agar tidak bentrok dengan service lain di environment development ini. Di dalam container, backend tetap listen di `3000` dan PostgreSQL tetap listen di `5432`.

Jalankan di background:

```bash
docker compose up --build -d
```

Lihat log:

```bash
docker compose logs -f backend
docker compose logs -f postgres
docker compose logs -f mosquitto
```

Stop service:

```bash
docker compose down
```

Stop sekaligus hapus volume database:

```bash
docker compose down -v
```

## Menjalankan Tanpa Docker

1. Install dependency:

```bash
cd /home/user/Documents/sentuh/Sentuh-project/node-api-termal/backend
bun install
```

2. Salin env:

```bash
cp .env.example .env
```

3. Sesuaikan nilai `DB_HOST`, `MQTT_BROKER`, dan `MQTT_PUBLIC_BROKER` jika Postgres/MQTT berjalan lokal.

Contoh untuk host machine:

```env
DB_HOST=localhost
MQTT_BROKER=tcp://localhost:1883
MQTT_PUBLIC_BROKER=tcp://localhost:1883
```

4. Jalankan migration:

```bash
bun run migrate
```

5. Jalankan app:

```bash
bun run dev
```

Atau:

```bash
bun run start
```

## Migration Database

Migration runner sederhana tersedia di [src/db-migrate.ts](/home/user/Documents/sentuh/Sentuh-project/node-api-termal/backend/src/db-migrate.ts).

Perintah:

```bash
bun run migrate
```

Perilaku migration runner:

- membuat table `schema_migrations` jika belum ada
- membaca semua file `.sql` dalam folder `migrations/`
- menjalankan migration berdasarkan urutan nama file
- melewati migration yang sudah pernah dijalankan

Dengan Docker Compose, migration dijalankan otomatis sebelum backend start.

## Scripts

Tersedia di [package.json](/home/user/Documents/sentuh/Sentuh-project/node-api-termal/backend/package.json):

```json
{
  "scripts": {
    "dev": "bun run --watch src/index.ts",
    "start": "bun run src/index.ts",
    "migrate": "bun run src/db-migrate.ts"
  }
}
```

## Health Check

Endpoint:

```http
GET /health
```

Response:

```json
{
  "status": "ok"
}
```

Contoh:

```bash
curl http://localhost:3001/health
```

## Data Model

### `pos_agents`

Menyimpan informasi agent yang sudah terdaftar atau sudah enroll.

Field penting:

- `agent_id`
- `outlet_id`
- `terminal_id`
- `device_name`
- `hostname`
- `os`
- `mqtt_client_id`
- `mqtt_username`
- `mqtt_password_hash`
- `status`
- `last_seen_at`
- `enrolled_at`

### `pos_agent_enrollment_tokens`

Menyimpan token enrollment dalam bentuk hash.

Field penting:

- `token_hash`
- `agent_id`
- `outlet_id`
- `terminal_id`
- `description`
- `expires_at`
- `used_at`

### `pos_agent_commands`

Menyimpan lifecycle command.

Field penting:

- `command_id`
- `agent_id`
- `api_type`
- `mqtt_type`
- `mqtt_action`
- `payload`
- `mqtt_payload`
- `status`
- `ack_status`
- `ack_message`
- `result_status`
- `result_output`
- `result_error`
- `issued_at`
- `sent_at`
- `acknowledged_at`
- `completed_at`

## MQTT Topic Resolver

Helper topic resolver ada di [src/mqtt/topics.ts](/home/user/Documents/sentuh/Sentuh-project/node-api-termal/backend/src/mqtt/topics.ts).

Fungsi yang tersedia:

- `resolveAgentCommandsTopic(agentId)`
- `resolveAgentCommandAcksTopic(agentId)`
- `resolveAgentCommandResultsTopic(agentId)`
- `resolveAgentPresenceTopic(agentId)`

Semua topic menggunakan prefix dari `MQTT_TOPIC_PREFIX`.

## Enrollment Flow

1. Admin membuat enrollment token.
2. Agent pertama kali start membawa `agent_id` dan `enrollment_token`.
3. Agent memanggil `POST /api/v1/pos-agents/enroll`.
4. Backend memvalidasi token:
   - token ada
   - token belum expired
   - token belum digunakan
   - jika token bound ke `agent_id`, maka `agent_id` harus cocok
5. Backend membuat atau update `pos_agents`.
6. Backend mengembalikan bootstrap MQTT.
7. Agent menyimpan bootstrap lokal lalu connect ke broker.

### Catatan POC

Untuk kebutuhan proof of concept, backend saat ini juga menerima token hardcoded berikut tanpa perlu membuat enrollment token di database:

```text
TOKEN-KASIR-01
```

Ini hanya fallback sementara untuk mempercepat integrasi agent saat POC. Flow enrollment token via API tetap tersedia dan tetap disarankan jika ingin meniru perilaku production lebih dekat.

## Command Flow

1. Client memanggil `POST /api/v1/pos-agents/{agent_id}/commands`
2. Backend validasi agent dan jenis command
3. Backend normalisasi command REST ke kontrak MQTT agent
4. Backend insert command dengan status `pending`
5. Backend publish command ke MQTT
6. Jika publish sukses, status berubah menjadi `sent`
7. Agent menerima command lalu kirim ACK
8. Backend menerima ACK lalu update ke `accepted` atau `rejected`
9. Agent menjalankan command lalu kirim RESULT
10. Backend menerima RESULT lalu update ke `succeeded` atau `failed`

## Normalisasi Command

REST API menerima command type berbentuk slash, tetapi backend mengubahnya menjadi kontrak MQTT berbasis domain executor dan `payload.action`.

Contoh `drawer/open`:

```json
{
  "type": "drawer/open",
  "payload": {
    "printer_name": "EPSON TM-T82"
  }
}
```

Menjadi payload MQTT:

```json
{
  "command_id": "cmd-uuid",
  "agent_id": "POS-KASIR-01",
  "type": "drawer",
  "payload": {
    "action": "open",
    "printer_name": "EPSON TM-T82"
  },
  "issued_at": "2026-05-13T02:00:00.000Z"
}
```

Contoh `printer/print`:

```json
{
  "type": "printer/print",
  "payload": {
    "printer_name": "EPSON TM-T82",
    "copies": 1,
    "content": {
      "store_name": "Toko Sentuh",
      "transaction_no": "TRX-0001",
      "total": 30000
    }
  }
}
```

Menjadi payload MQTT:

```json
{
  "command_id": "cmd-uuid",
  "agent_id": "POS-KASIR-01",
  "type": "printer",
  "payload": {
    "action": "print",
    "printer_name": "EPSON TM-T82",
    "copies": 1,
    "content": {
      "store_name": "Toko Sentuh",
      "transaction_no": "TRX-0001",
      "total": 30000
    }
  },
  "issued_at": "2026-05-13T02:00:00.000Z"
}
```

## State Transition Command

Normal:

- `pending -> sent -> accepted -> succeeded`
- `pending -> sent -> accepted -> failed`
- `pending -> sent -> rejected`

Jika publish gagal:

- `pending -> failed_to_send`

## Security

Implementasi minimal saat ini:

- admin API menggunakan header `X-API-Key`
- endpoint enrollment tidak memakai API key, tetapi wajib `enrollment_token`
- token enrollment disimpan dalam bentuk hash
- password MQTT agent disimpan sebagai hash di database
- password bootstrap asli hanya dikirim saat proses enroll

Catatan:

- konfigurasi Mosquitto development saat ini `allow_anonymous true`
- ini hanya cocok untuk local development
- untuk production, gunakan autentikasi broker dan ACL

## Error Format

Semua error dikembalikan dalam format:

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Readable message"
  }
}
```

Success response dikembalikan dalam format:

```json
{
  "data": {}
}
```

## API Documentation

Base URL local:

```text
http://localhost:3001
```

### 1. Create Enrollment Token

Endpoint:

```http
POST /api/v1/enrollment-tokens
```

Auth:

- `X-API-Key: dev-api-key`

Request body:

```json
{
  "agent_id": "POS-KASIR-01",
  "outlet_id": "OUTLET-001",
  "terminal_id": "TERMINAL-01",
  "description": "Kasir 1 Outlet 001",
  "expires_in_hours": 168
}
```

Response:

```json
{
  "data": {
    "agent_id": "POS-KASIR-01",
    "token": "generated-token",
    "expires_at": "2026-05-20T00:00:00.000Z"
  }
}
```

Contoh curl:

```bash
curl -X POST http://localhost:3001/api/v1/enrollment-tokens \
  -H 'Content-Type: application/json' \
  -H 'X-API-Key: dev-api-key' \
  -d '{
    "agent_id": "POS-KASIR-01",
    "outlet_id": "OUTLET-001",
    "terminal_id": "TERMINAL-01",
    "description": "Kasir 1 Outlet 001",
    "expires_in_hours": 168
  }'
```

### 2. Enroll POS Agent

Endpoint:

```http
POST /api/v1/pos-agents/enroll
```

Auth:

- public endpoint
- wajib mengirim `enrollment_token` di body

Request body:

```json
{
  "agent_id": "POS-KASIR-01",
  "enrollment_token": "TOKEN-KASIR-01",
  "outlet_id": "OUTLET-001",
  "terminal_id": "TERMINAL-01",
  "device_name": "Kasir 1",
  "hostname": "PC-KASIR-01",
  "os": "Windows 10"
}
```

Response:

```json
{
  "data": {
    "agent_id": "POS-KASIR-01",
    "mqtt": {
      "enabled": true,
      "broker_url": "tcp://localhost:1883",
      "client_id": "pos-agent-POS-KASIR-01",
      "username": "pos_agent",
      "password": "pos_agent_password",
      "qos": 1,
      "topics": {
        "commands": "pos/v1/agents/POS-KASIR-01/commands",
        "command_acks": "pos/v1/agents/POS-KASIR-01/command-acks",
        "command_results": "pos/v1/agents/POS-KASIR-01/command-results",
        "presence": "pos/v1/agents/POS-KASIR-01/presence"
      }
    }
  }
}
```

Contoh curl:

```bash
curl -X POST http://localhost:3001/api/v1/pos-agents/enroll \
  -H 'Content-Type: application/json' \
  -d '{
    "agent_id": "POS-KASIR-01",
    "enrollment_token": "TOKEN_DARI_CREATE_ENROLLMENT_TOKEN",
    "outlet_id": "OUTLET-001",
    "terminal_id": "TERMINAL-01",
    "device_name": "Kasir 1",
    "hostname": "PC-KASIR-01",
    "os": "Windows 10"
  }'
```

### 3. List POS Agents

Endpoint:

```http
GET /api/v1/pos-agents
```

Auth:

- `X-API-Key`

Contoh curl:

```bash
curl http://localhost:3001/api/v1/pos-agents \
  -H 'X-API-Key: dev-api-key'
```

### 4. Get POS Agent Detail

Endpoint:

```http
GET /api/v1/pos-agents/{agent_id}
```

Contoh:

```bash
curl http://localhost:3001/api/v1/pos-agents/POS-KASIR-01 \
  -H 'X-API-Key: dev-api-key'
```

### 5. Create Command

Endpoint:

```http
POST /api/v1/pos-agents/{agent_id}/commands
```

Auth:

- `X-API-Key`

Supported `type`:

- `drawer/open`
- `printer/print`

#### Payload `drawer/open`

```json
{
  "type": "drawer/open",
  "payload": {
    "printer_name": "EPSON TM-T82",
    "pulse_pin": 2,
    "pulse_on_ms": 100,
    "pulse_off_ms": 100
  }
}
```

Contoh curl:

```bash
curl -X POST http://localhost:3001/api/v1/pos-agents/POS-KASIR-01/commands \
  -H 'Content-Type: application/json' \
  -H 'X-API-Key: dev-api-key' \
  -d '{
    "type": "drawer/open",
    "payload": {
      "printer_name": "EPSON TM-T82",
      "pulse_pin": 2,
      "pulse_on_ms": 100,
      "pulse_off_ms": 100
    }
  }'
```

#### Payload `printer/print`

```json
{
  "type": "printer/print",
  "payload": {
    "printer_name": "EPSON TM-T82",
    "copies": 1,
    "content": {
      "store_name": "Toko Sentuh",
      "transaction_no": "TRX-0001",
      "cashier": "Kasir 1",
      "items": [
        {
          "name": "Kopi Susu",
          "qty": 2,
          "price": 15000,
          "subtotal": 30000
        }
      ],
      "total": 30000,
      "paid": 50000,
      "change": 20000,
      "footer": "Terima kasih"
    }
  }
}
```

Contoh curl:

```bash
curl -X POST http://localhost:3001/api/v1/pos-agents/POS-KASIR-01/commands \
  -H 'Content-Type: application/json' \
  -H 'X-API-Key: dev-api-key' \
  -d '{
    "type": "printer/print",
    "payload": {
      "printer_name": "EPSON TM-T82",
      "copies": 1,
      "content": {
        "store_name": "Toko Sentuh",
        "transaction_no": "TRX-0001",
        "cashier": "Kasir 1",
        "items": [
          {
            "name": "Kopi Susu",
            "qty": 2,
            "price": 15000,
            "subtotal": 30000
          }
        ],
        "total": 30000,
        "paid": 50000,
        "change": 20000,
        "footer": "Terima kasih"
      }
    }
  }'
```

Response contoh:

```json
{
  "data": {
    "command_id": "cmd-123",
    "agent_id": "POS-KASIR-01",
    "type": "printer/print",
    "api_type": "printer/print",
    "mqtt_type": "printer",
    "mqtt_action": "print",
    "status": "sent",
    "ack_status": null,
    "ack_message": null,
    "result_status": null,
    "result_output": null,
    "result_error": null,
    "payload": {},
    "mqtt_payload": {
      "action": "print"
    },
    "issued_at": "2026-05-13T02:00:00.000Z",
    "sent_at": "2026-05-13T02:00:00.100Z",
    "acknowledged_at": null,
    "completed_at": null,
    "created_at": "2026-05-13T02:00:00.000Z",
    "updated_at": "2026-05-13T02:00:00.100Z"
  }
}
```

### 6. List Commands By Agent

Endpoint:

```http
GET /api/v1/pos-agents/{agent_id}/commands
```

Contoh:

```bash
curl http://localhost:3001/api/v1/pos-agents/POS-KASIR-01/commands \
  -H 'X-API-Key: dev-api-key'
```

### 7. Get Command Detail

Endpoint:

```http
GET /api/v1/commands/{command_id}
```

Contoh:

```bash
curl http://localhost:3001/api/v1/commands/cmd-123 \
  -H 'X-API-Key: dev-api-key'
```

### 8. List All Commands

Endpoint:

```http
GET /api/v1/commands
```

Optional query params:

- `agent_id`
- `status`
- `limit`
- `offset`

Contoh:

```bash
curl 'http://localhost:3001/api/v1/commands?agent_id=POS-KASIR-01&status=accepted&limit=20&offset=0' \
  -H 'X-API-Key: dev-api-key'
```

## MQTT Payload Reference

### Command Payload Dari Backend

Topic:

```text
pos/v1/agents/{agent_id}/commands
```

Payload:

```json
{
  "command_id": "cmd-...",
  "agent_id": "POS-KASIR-01",
  "type": "printer",
  "payload": {
    "action": "print"
  },
  "issued_at": "2026-05-13T02:00:00.000Z"
}
```

### ACK Payload Dari Agent

Topic:

```text
pos/v1/agents/{agent_id}/command-acks
```

Payload:

```json
{
  "command_id": "cmd-...",
  "agent_id": "POS-KASIR-01",
  "status": "accepted",
  "message": "Command diterima agent",
  "timestamp": "2026-05-13T02:00:01.000Z"
}
```

Status ACK:

- `accepted`
- `rejected`

### RESULT Payload Dari Agent

Topic:

```text
pos/v1/agents/{agent_id}/command-results
```

Success:

```json
{
  "command_id": "cmd-...",
  "agent_id": "POS-KASIR-01",
  "status": "succeeded",
  "output": {
    "action": "print",
    "printer_name": "EPSON TM-T82",
    "copies": 1
  },
  "error": null,
  "timestamp": "2026-05-13T02:00:03.000Z"
}
```

Failed:

```json
{
  "command_id": "cmd-...",
  "agent_id": "POS-KASIR-01",
  "status": "failed",
  "output": null,
  "error": {
    "code": "PRINTER_NOT_FOUND",
    "message": "Printer tidak ditemukan"
  },
  "timestamp": "2026-05-13T02:00:03.000Z"
}
```

### Presence Payload Dari Agent

Topic:

```text
pos/v1/agents/{agent_id}/presence
```

Payload:

```json
{
  "agent_id": "POS-KASIR-01",
  "status": "online",
  "timestamp": "2026-05-13T02:00:05.000Z"
}
```

## Simulasi MQTT Dengan `mosquitto_pub`

### Simulasi ACK Accepted

```bash
mosquitto_pub -h localhost -p 1883 \
  -t 'pos/v1/agents/POS-KASIR-01/command-acks' \
  -m '{
    "command_id": "cmd-REPLACE_ME",
    "agent_id": "POS-KASIR-01",
    "status": "accepted",
    "message": "Command diterima agent",
    "timestamp": "2026-05-13T02:00:01.000Z"
  }'
```

### Simulasi ACK Rejected

```bash
mosquitto_pub -h localhost -p 1883 \
  -t 'pos/v1/agents/POS-KASIR-01/command-acks' \
  -m '{
    "command_id": "cmd-REPLACE_ME",
    "agent_id": "POS-KASIR-01",
    "status": "rejected",
    "message": "Command ditolak agent",
    "timestamp": "2026-05-13T02:00:01.000Z"
  }'
```

### Simulasi RESULT Succeeded

```bash
mosquitto_pub -h localhost -p 1883 \
  -t 'pos/v1/agents/POS-KASIR-01/command-results' \
  -m '{
    "command_id": "cmd-REPLACE_ME",
    "agent_id": "POS-KASIR-01",
    "status": "succeeded",
    "output": {
      "action": "print",
      "printer_name": "EPSON TM-T82",
      "copies": 1
    },
    "error": null,
    "timestamp": "2026-05-13T02:00:03.000Z"
  }'
```

### Simulasi RESULT Failed

```bash
mosquitto_pub -h localhost -p 1883 \
  -t 'pos/v1/agents/POS-KASIR-01/command-results' \
  -m '{
    "command_id": "cmd-REPLACE_ME",
    "agent_id": "POS-KASIR-01",
    "status": "failed",
    "output": null,
    "error": {
      "code": "PRINTER_NOT_FOUND",
      "message": "Printer tidak ditemukan"
    },
    "timestamp": "2026-05-13T02:00:03.000Z"
  }'
```

### Simulasi Presence Online

```bash
mosquitto_pub -h localhost -p 1883 \
  -t 'pos/v1/agents/POS-KASIR-01/presence' \
  -m '{
    "agent_id": "POS-KASIR-01",
    "status": "online",
    "timestamp": "2026-05-13T02:00:05.000Z"
  }'
```

## Cara Uji End-to-End

1. Jalankan `docker compose up --build`
2. Buat enrollment token
3. Enroll agent dan simpan bootstrap MQTT
4. Buat command via REST API
5. Simulasikan ACK via `mosquitto_pub`
6. Simulasikan RESULT via `mosquitto_pub`
7. Cek status command via `GET /api/v1/commands/{command_id}`

## Deployment Notes

### Docker Image

Build image:

```bash
docker build -t pos-mqtt-backend .
```

Run image:

```bash
docker run --rm -p 3001:3000 --env-file .env pos-mqtt-backend
```

### Deployment Minimum Recommendation

- jalankan backend di container terpisah
- gunakan PostgreSQL managed service atau instance dedicated
- gunakan broker MQTT dengan authentication dan ACL
- letakkan backend di belakang reverse proxy
- simpan env sensitif di secret manager, bukan committed file
- aktifkan TLS untuk koneksi HTTP dan idealnya juga MQTT

### Environment Untuk Staging/Production

Hal yang sebaiknya diubah:

- `APP_API_KEY` jangan pakai default
- `DB_PASSWORD` harus kuat
- `DB_SSL=true` jika database mendukung SSL
- `MQTT_USERNAME` dan `MQTT_PASSWORD` isi sesuai broker
- `MQTT_PUBLIC_BROKER` arahkan ke hostname/IP yang bisa diakses agent
- `MQTT_AGENT_PASSWORD` jangan gunakan nilai development
- Mosquitto jangan memakai `allow_anonymous true`

### Reverse Proxy

Jika diletakkan di belakang Nginx atau load balancer:

- expose backend hanya ke internal network bila memungkinkan
- publish endpoint HTTP/HTTPS sesuai kebutuhan integrator
- tambahkan health check ke `GET /health`

### Persistence

Yang wajib persisten:

- volume PostgreSQL
- konfigurasi broker MQTT
- secret environment

## Logging dan Operasional

Saat ini logging masih sederhana via `console.log` dan `console.error`.

Untuk pengembangan berikutnya, biasanya berguna menambahkan:

- structured logging JSON
- request ID / correlation ID
- metrics command throughput
- retry / dead-letter strategy untuk publish error

## Batasan Saat Ini

- autentikasi admin masih API key statis
- credential agent masih global dari env untuk mode development
- belum ada per-agent MQTT credential rotation
- belum ada retry publish command
- belum ada audit log terpisah

Semua itu sengaja ditahan dulu agar service tetap fokus pada command bus yang stabil dan mudah dikembangkan.

## Troubleshooting

### `GET /health` tidak bisa diakses

Periksa:

- container `backend` berjalan
- port `3001` tidak bentrok
- log backend tidak menunjukkan error koneksi DB

### Migration gagal

Periksa:

- PostgreSQL sudah siap menerima koneksi
- env `DB_*` benar
- user DB punya izin create table

### Command status berhenti di `failed_to_send`

Periksa:

- backend benar-benar terhubung ke broker MQTT
- `MQTT_ENABLED=true`
- `MQTT_BROKER` benar
- log backend menunjukkan koneksi MQTT sukses

### ACK/RESULT tidak masuk

Periksa:

- agent publish ke topic yang benar
- `MQTT_TOPIC_PREFIX` sama antara backend dan agent
- payload JSON valid
- `command_id` cocok dengan data di database

### Agent berhasil enroll tapi tidak bisa connect broker

Periksa:

- nilai `broker_url` yang diterima agent
- port broker terbuka dari sisi device agent
- credential MQTT sesuai kebijakan broker

## File Penting

- [src/index.ts](/home/user/Documents/sentuh/Sentuh-project/node-api-termal/backend/src/index.ts): bootstrap HTTP server dan wiring service
- [src/config.ts](/home/user/Documents/sentuh/Sentuh-project/node-api-termal/backend/src/config.ts): parsing environment variables
- [src/db-migrate.ts](/home/user/Documents/sentuh/Sentuh-project/node-api-termal/backend/src/db-migrate.ts): migration runner
- [src/mqtt/topics.ts](/home/user/Documents/sentuh/Sentuh-project/node-api-termal/backend/src/mqtt/topics.ts): resolver topic MQTT
- [src/mqtt/subscriber.ts](/home/user/Documents/sentuh/Sentuh-project/node-api-termal/backend/src/mqtt/subscriber.ts): routing ACK/RESULT/presence
- [src/modules/pos-agent/service.ts](/home/user/Documents/sentuh/Sentuh-project/node-api-termal/backend/src/modules/pos-agent/service.ts): enrollment logic
- [src/modules/pos-command/service.ts](/home/user/Documents/sentuh/Sentuh-project/node-api-termal/backend/src/modules/pos-command/service.ts): publish command dan update status

## Pengembangan Lanjutan Yang Masuk Akal

- per-agent MQTT credential
- JWT atau auth service untuk admin API
- webhook/event streaming untuk perubahan status command
- retry dan timeout policy
- OpenAPI spec / Swagger generation
- test integration untuk DB + MQTT

## Quick Start Singkat

```bash
cd /home/user/Documents/sentuh/Sentuh-project/node-api-termal/backend
docker compose up --build
curl http://localhost:3001/health
```

Jika response:

```json
{
  "status": "ok"
}
```

berarti service sudah hidup dan siap diuji lebih lanjut.
