CREATE TABLE IF NOT EXISTS pos_agent_commands (
    id BIGSERIAL PRIMARY KEY,
    command_id VARCHAR(100) NOT NULL UNIQUE,
    agent_id VARCHAR(100) NOT NULL,
    api_type VARCHAR(100) NOT NULL,
    mqtt_type VARCHAR(100) NOT NULL,
    mqtt_action VARCHAR(100) NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    mqtt_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    status VARCHAR(50) NOT NULL DEFAULT 'pending',
    ack_status VARCHAR(50),
    ack_message TEXT,
    result_status VARCHAR(50),
    result_output JSONB,
    result_error JSONB,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    sent_at TIMESTAMPTZ,
    acknowledged_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pos_agent_commands_agent_id
    ON pos_agent_commands(agent_id);

CREATE INDEX IF NOT EXISTS idx_pos_agent_commands_status
    ON pos_agent_commands(status);

CREATE INDEX IF NOT EXISTS idx_pos_agent_commands_created_at
    ON pos_agent_commands(created_at);
