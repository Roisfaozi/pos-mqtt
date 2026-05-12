ALTER TABLE pos_agent_commands
    ADD COLUMN IF NOT EXISTS api_type VARCHAR(100);

ALTER TABLE pos_agent_commands
    ADD COLUMN IF NOT EXISTS mqtt_type VARCHAR(100);

ALTER TABLE pos_agent_commands
    ADD COLUMN IF NOT EXISTS mqtt_action VARCHAR(100);

ALTER TABLE pos_agent_commands
    ADD COLUMN IF NOT EXISTS mqtt_payload JSONB NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_name = 'pos_agent_commands'
          AND column_name = 'type'
    ) THEN
        UPDATE pos_agent_commands
        SET
            api_type = COALESCE(api_type, type),
            mqtt_type = COALESCE(
                mqtt_type,
                CASE
                    WHEN COALESCE(api_type, type) = 'drawer/open' THEN 'drawer'
                    WHEN COALESCE(api_type, type) = 'printer/print' THEN 'printer'
                    ELSE split_part(COALESCE(api_type, type), '/', 1)
                END
            ),
            mqtt_action = COALESCE(
                mqtt_action,
                CASE
                    WHEN COALESCE(api_type, type) = 'drawer/open' THEN 'open'
                    WHEN COALESCE(api_type, type) = 'printer/print' THEN 'print'
                    ELSE split_part(COALESCE(api_type, type), '/', 2)
                END
            ),
            mqtt_payload = CASE
                WHEN mqtt_payload = '{}'::jsonb AND payload IS NOT NULL THEN
                    jsonb_build_object(
                        'action',
                        CASE
                            WHEN COALESCE(api_type, type) = 'drawer/open' THEN 'open'
                            WHEN COALESCE(api_type, type) = 'printer/print' THEN 'print'
                            ELSE split_part(COALESCE(api_type, type), '/', 2)
                        END
                    ) || payload
                ELSE mqtt_payload
            END;
    ELSE
        UPDATE pos_agent_commands
        SET
            api_type = COALESCE(api_type, 'unknown/unknown'),
            mqtt_type = COALESCE(mqtt_type, split_part(api_type, '/', 1), 'unknown'),
            mqtt_action = COALESCE(mqtt_action, split_part(api_type, '/', 2), 'unknown'),
            mqtt_payload = CASE
                WHEN mqtt_payload = '{}'::jsonb AND payload IS NOT NULL THEN
                    jsonb_build_object(
                        'action',
                        COALESCE(split_part(api_type, '/', 2), 'unknown')
                    ) || payload
                ELSE mqtt_payload
            END;
    END IF;
END $$;

UPDATE pos_agent_commands
SET
    api_type = COALESCE(api_type, 'unknown/unknown'),
    mqtt_type = COALESCE(mqtt_type, 'unknown'),
    mqtt_action = COALESCE(mqtt_action, 'unknown');

ALTER TABLE pos_agent_commands
    ALTER COLUMN api_type SET NOT NULL;

ALTER TABLE pos_agent_commands
    ALTER COLUMN mqtt_type SET NOT NULL;

ALTER TABLE pos_agent_commands
    ALTER COLUMN mqtt_action SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_pos_agent_commands_api_type
    ON pos_agent_commands(api_type);

CREATE INDEX IF NOT EXISTS idx_pos_agent_commands_mqtt_type
    ON pos_agent_commands(mqtt_type);

CREATE INDEX IF NOT EXISTS idx_pos_agent_commands_mqtt_action
    ON pos_agent_commands(mqtt_action);