CREATE TABLE IF NOT EXISTS pos_agents (
    id BIGSERIAL PRIMARY KEY,
    agent_id VARCHAR(100) NOT NULL UNIQUE,
    outlet_id VARCHAR(100),
    terminal_id VARCHAR(100),
    device_name VARCHAR(255),
    hostname VARCHAR(255),
    os VARCHAR(100),
    mqtt_client_id VARCHAR(255),
    mqtt_username VARCHAR(255),
    mqtt_password_hash TEXT,
    status VARCHAR(50) NOT NULL DEFAULT 'registered',
    last_seen_at TIMESTAMPTZ,
    enrolled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
