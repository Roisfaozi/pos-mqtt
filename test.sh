#!/usr/bin/env bash

set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:3001}"
API_KEY="${API_KEY:-dev-api-key}"
AGENT_ID="${AGENT_ID:-POS-KASIR-01}"
OUTLET_ID="${OUTLET_ID:-OUTLET-001}"
TERMINAL_ID="${TERMINAL_ID:-TERMINAL-01}"
PRINTER_NAME="${PRINTER_NAME:-EPSON TM-T82}"
MQTT_HOST="${MQTT_HOST:-localhost}"
MQTT_TOPIC_PREFIX="${MQTT_TOPIC_PREFIX:-pos/v1}"
BACKEND_DIR="${BACKEND_DIR:-backend}"

command_exists() {
  command -v "$1" >/dev/null 2>&1
}

require_command() {
  if ! command_exists "$1"; then
    echo "ERROR: command '$1' belum terinstall."
    exit 1
  fi
}

json_get() {
  local json="$1"
  local path="$2"

  if command_exists jq; then
    echo "$json" | jq -r "$path"
  else
    echo "ERROR: jq dibutuhkan untuk parsing JSON."
    exit 1
  fi
}

http_get() {
  local url="$1"

  curl -sS "$url" \
    -H "X-API-Key: ${API_KEY}"
}

http_post() {
  local url="$1"
  local body="$2"

  curl -sS -X POST "$url" \
    -H "Content-Type: application/json" \
    -H "X-API-Key: ${API_KEY}" \
    -d "$body"
}

http_post_public() {
  local url="$1"
  local body="$2"

  curl -sS -X POST "$url" \
    -H "Content-Type: application/json" \
    -d "$body"
}

mqtt_pub() {
  local topic="$1"
  local payload="$2"

  docker compose -f "${BACKEND_DIR}/docker-compose.yml" exec -T mosquitto mosquitto_pub \
    -h "$MQTT_HOST" \
    -t "$topic" \
    -m "$payload"
}

assert_equals() {
  local expected="$1"
  local actual="$2"
  local message="$3"

  if [ "$expected" != "$actual" ]; then
    echo "ERROR: ${message}. expected='${expected}' actual='${actual}'"
    exit 1
  fi
}

print_section() {
  echo
  echo "============================================================"
  echo "$1"
  echo "============================================================"
}

require_command curl
require_command jq
require_command docker

print_section "1. Health check backend"

HEALTH_RESPONSE="$(curl -sS "${BASE_URL}/health")"
echo "$HEALTH_RESPONSE"

HEALTH_STATUS="$(json_get "$HEALTH_RESPONSE" '.status')"

if [ "$HEALTH_STATUS" != "ok" ]; then
  echo "ERROR: Backend health tidak ok."
  exit 1
fi

echo "OK: Backend aktif."

print_section "2. Create enrollment token"

CREATE_TOKEN_BODY="$(cat <<JSON
{
  "agent_id": "${AGENT_ID}",
  "outlet_id": "${OUTLET_ID}",
  "terminal_id": "${TERMINAL_ID}",
  "description": "E2E test agent ${AGENT_ID}",
  "expires_in_hours": 168
}
JSON
)"

TOKEN_RESPONSE="$(http_post "${BASE_URL}/api/v1/enrollment-tokens" "$CREATE_TOKEN_BODY")"
echo "$TOKEN_RESPONSE" | jq .

ENROLLMENT_TOKEN="$(json_get "$TOKEN_RESPONSE" '.data.token')"

if [ -z "$ENROLLMENT_TOKEN" ] || [ "$ENROLLMENT_TOKEN" = "null" ]; then
  echo "ERROR: Gagal mendapatkan enrollment token."
  exit 1
fi

echo "OK: Enrollment token dibuat."

print_section "3. Enroll POS agent"

ENROLL_BODY="$(cat <<JSON
{
  "agent_id": "${AGENT_ID}",
  "enrollment_token": "${ENROLLMENT_TOKEN}",
  "outlet_id": "${OUTLET_ID}",
  "terminal_id": "${TERMINAL_ID}",
  "device_name": "Kasir E2E",
  "hostname": "PC-KASIR-E2E",
  "os": "Linux Test"
}
JSON
)"

ENROLL_RESPONSE="$(http_post_public "${BASE_URL}/api/v1/pos-agents/enroll" "$ENROLL_BODY")"
echo "$ENROLL_RESPONSE" | jq .

COMMANDS_TOPIC="$(json_get "$ENROLL_RESPONSE" '.data.mqtt.topics.commands')"
ACK_TOPIC="$(json_get "$ENROLL_RESPONSE" '.data.mqtt.topics.command_acks')"
RESULT_TOPIC="$(json_get "$ENROLL_RESPONSE" '.data.mqtt.topics.command_results')"

if [ -z "$COMMANDS_TOPIC" ] || [ "$COMMANDS_TOPIC" = "null" ]; then
  echo "ERROR: Bootstrap MQTT tidak mengandung topic commands."
  exit 1
fi

echo "OK: Agent enrolled."
echo "Commands topic: ${COMMANDS_TOPIC}"
echo "ACK topic:      ${ACK_TOPIC}"
echo "Result topic:   ${RESULT_TOPIC}"

print_section "4. Create command drawer/open"

DRAWER_BODY="$(cat <<JSON
{
  "type": "drawer/open",
  "payload": {
    "printer_name": "${PRINTER_NAME}",
    "pulse_pin": 2,
    "pulse_on_ms": 100,
    "pulse_off_ms": 100
  }
}
JSON
)"

DRAWER_RESPONSE="$(http_post "${BASE_URL}/api/v1/pos-agents/${AGENT_ID}/commands" "$DRAWER_BODY")"
echo "$DRAWER_RESPONSE" | jq .

DRAWER_COMMAND_ID="$(json_get "$DRAWER_RESPONSE" '.data.command_id')"
DRAWER_STATUS="$(json_get "$DRAWER_RESPONSE" '.data.status')"
DRAWER_API_TYPE="$(json_get "$DRAWER_RESPONSE" '.data.api_type')"
DRAWER_MQTT_TYPE="$(json_get "$DRAWER_RESPONSE" '.data.mqtt_type')"
DRAWER_MQTT_ACTION="$(json_get "$DRAWER_RESPONSE" '.data.mqtt_action')"
DRAWER_MQTT_PAYLOAD_ACTION="$(json_get "$DRAWER_RESPONSE" '.data.mqtt_payload.action')"

if [ -z "$DRAWER_COMMAND_ID" ] || [ "$DRAWER_COMMAND_ID" = "null" ]; then
  echo "ERROR: Gagal create drawer command."
  exit 1
fi

assert_equals "drawer/open" "$DRAWER_API_TYPE" "Drawer api_type harus drawer/open"
assert_equals "drawer" "$DRAWER_MQTT_TYPE" "Drawer mqtt_type harus drawer"
assert_equals "open" "$DRAWER_MQTT_ACTION" "Drawer mqtt_action harus open"
assert_equals "open" "$DRAWER_MQTT_PAYLOAD_ACTION" "Drawer mqtt_payload.action harus open"

echo "OK: Drawer command created: ${DRAWER_COMMAND_ID}"
echo "Initial status: ${DRAWER_STATUS}"

print_section "5. Simulasi ACK drawer/open"

DRAWER_ACK_PAYLOAD="$(cat <<JSON
{
  "command_id": "${DRAWER_COMMAND_ID}",
  "agent_id": "${AGENT_ID}",
  "status": "accepted",
  "message": "Drawer command accepted by simulated agent",
  "timestamp": "$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")"
}
JSON
)"

mqtt_pub "$ACK_TOPIC" "$DRAWER_ACK_PAYLOAD"

sleep 1

DRAWER_AFTER_ACK="$(http_get "${BASE_URL}/api/v1/commands/${DRAWER_COMMAND_ID}")"
echo "$DRAWER_AFTER_ACK" | jq .

DRAWER_STATUS_AFTER_ACK="$(json_get "$DRAWER_AFTER_ACK" '.data.status')"

if [ "$DRAWER_STATUS_AFTER_ACK" != "accepted" ]; then
  echo "ERROR: Drawer status setelah ACK harus accepted, aktual: ${DRAWER_STATUS_AFTER_ACK}"
  exit 1
fi

echo "OK: Drawer ACK processed."

print_section "6. Simulasi RESULT drawer/open"

DRAWER_RESULT_PAYLOAD="$(cat <<JSON
{
  "command_id": "${DRAWER_COMMAND_ID}",
  "agent_id": "${AGENT_ID}",
  "status": "succeeded",
  "output": {
    "action": "open",
    "printer_name": "${PRINTER_NAME}"
  },
  "error": null,
  "timestamp": "$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")"
}
JSON
)"

mqtt_pub "$RESULT_TOPIC" "$DRAWER_RESULT_PAYLOAD"

sleep 1

DRAWER_FINAL="$(http_get "${BASE_URL}/api/v1/commands/${DRAWER_COMMAND_ID}")"
echo "$DRAWER_FINAL" | jq .

DRAWER_FINAL_STATUS="$(json_get "$DRAWER_FINAL" '.data.status')"

if [ "$DRAWER_FINAL_STATUS" != "succeeded" ]; then
  echo "ERROR: Drawer final status harus succeeded, aktual: ${DRAWER_FINAL_STATUS}"
  exit 1
fi

echo "OK: Drawer command succeeded."

print_section "7. Create command printer/print"

PRINTER_BODY="$(cat <<JSON
{
  "type": "printer/print",
  "payload": {
    "printer_name": "${PRINTER_NAME}",
    "copies": 1,
    "content": {
      "store_name": "Toko Sentuh",
      "transaction_no": "TRX-E2E-001",
      "cashier": "Kasir E2E",
      "items": [
        {
          "name": "Kopi Susu",
          "qty": 2,
          "price": 15000,
          "subtotal": 30000
        },
        {
          "name": "Roti",
          "qty": 1,
          "price": 10000,
          "subtotal": 10000
        }
      ],
      "total": 40000,
      "paid": 50000,
      "change": 10000,
      "footer": "Terima kasih"
    }
  }
}
JSON
)"

PRINTER_RESPONSE="$(http_post "${BASE_URL}/api/v1/pos-agents/${AGENT_ID}/commands" "$PRINTER_BODY")"
echo "$PRINTER_RESPONSE" | jq .

PRINTER_COMMAND_ID="$(json_get "$PRINTER_RESPONSE" '.data.command_id')"
PRINTER_API_TYPE="$(json_get "$PRINTER_RESPONSE" '.data.api_type')"
PRINTER_MQTT_TYPE="$(json_get "$PRINTER_RESPONSE" '.data.mqtt_type')"
PRINTER_MQTT_ACTION="$(json_get "$PRINTER_RESPONSE" '.data.mqtt_action')"
PRINTER_MQTT_PAYLOAD_ACTION="$(json_get "$PRINTER_RESPONSE" '.data.mqtt_payload.action')"

if [ -z "$PRINTER_COMMAND_ID" ] || [ "$PRINTER_COMMAND_ID" = "null" ]; then
  echo "ERROR: Gagal create printer command."
  exit 1
fi

assert_equals "printer/print" "$PRINTER_API_TYPE" "Printer api_type harus printer/print"
assert_equals "printer" "$PRINTER_MQTT_TYPE" "Printer mqtt_type harus printer"
assert_equals "print" "$PRINTER_MQTT_ACTION" "Printer mqtt_action harus print"
assert_equals "print" "$PRINTER_MQTT_PAYLOAD_ACTION" "Printer mqtt_payload.action harus print"

echo "OK: Printer command created: ${PRINTER_COMMAND_ID}"

print_section "8. Simulasi ACK printer/print"

PRINTER_ACK_PAYLOAD="$(cat <<JSON
{
  "command_id": "${PRINTER_COMMAND_ID}",
  "agent_id": "${AGENT_ID}",
  "status": "accepted",
  "message": "Printer command accepted by simulated agent",
  "timestamp": "$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")"
}
JSON
)"

mqtt_pub "$ACK_TOPIC" "$PRINTER_ACK_PAYLOAD"

sleep 1

PRINTER_AFTER_ACK="$(http_get "${BASE_URL}/api/v1/commands/${PRINTER_COMMAND_ID}")"
echo "$PRINTER_AFTER_ACK" | jq .

PRINTER_STATUS_AFTER_ACK="$(json_get "$PRINTER_AFTER_ACK" '.data.status')"

if [ "$PRINTER_STATUS_AFTER_ACK" != "accepted" ]; then
  echo "ERROR: Printer status setelah ACK harus accepted, aktual: ${PRINTER_STATUS_AFTER_ACK}"
  exit 1
fi

echo "OK: Printer ACK processed."

print_section "9. Simulasi RESULT printer/print"

PRINTER_RESULT_PAYLOAD="$(cat <<JSON
{
  "command_id": "${PRINTER_COMMAND_ID}",
  "agent_id": "${AGENT_ID}",
  "status": "succeeded",
  "output": {
    "action": "print",
    "printer_name": "${PRINTER_NAME}",
    "copies": 1
  },
  "error": null,
  "timestamp": "$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")"
}
JSON
)"

mqtt_pub "$RESULT_TOPIC" "$PRINTER_RESULT_PAYLOAD"

sleep 1

PRINTER_FINAL="$(http_get "${BASE_URL}/api/v1/commands/${PRINTER_COMMAND_ID}")"
echo "$PRINTER_FINAL" | jq .

PRINTER_FINAL_STATUS="$(json_get "$PRINTER_FINAL" '.data.status')"

if [ "$PRINTER_FINAL_STATUS" != "succeeded" ]; then
  echo "ERROR: Printer final status harus succeeded, aktual: ${PRINTER_FINAL_STATUS}"
  exit 1
fi

echo "OK: Printer command succeeded."

print_section "10. E2E test selesai"

echo "SUCCESS: Backend POS MQTT E2E test passed."
echo
echo "Drawer command ID : ${DRAWER_COMMAND_ID}"
echo "Printer command ID: ${PRINTER_COMMAND_ID}"
