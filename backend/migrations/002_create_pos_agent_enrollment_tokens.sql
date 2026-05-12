CREATE TABLE IF NOT EXISTS pos_agent_enrollment_tokens (
    id BIGSERIAL PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    agent_id VARCHAR(100),
    outlet_id VARCHAR(100),
    terminal_id VARCHAR(100),
    description TEXT,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pos_agent_enrollment_tokens_agent_id
    ON pos_agent_enrollment_tokens(agent_id);
