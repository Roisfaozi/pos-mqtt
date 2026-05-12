ALTER TABLE pos_agent_commands
    ADD COLUMN IF NOT EXISTS api_type VARCHAR(100);

ALTER TABLE pos_agent_commands
    ADD COLUMN IF NOT EXISTS mqtt_type VARCHAR(100);

ALTER TABLE pos_agent_commands
    ADD COLUMN IF NOT EXISTS mqtt_action VARCHAR(100);

ALTER TABLE pos_agent_commands
    ADD COLUMN IF NOT EXISTS mqtt_payload JSONB NOT NULL DEFAULT '{}'::jsonb;

UPDATE pos_agent_commands
SET
    api_type = COALESCE(api_type, type),
    mqtt_type = COALESCE(
        mqtt_type,
        CASE
            WHEN COALESCE(api_type, type) = 'drawer/open' THEN 'drawer'
            WHEN COALESCE(api_type, type) = 'printer/print' THEN 'printer'
            ELSE COALESCE(api_type, type)
        END
    ),
    mqtt_action = COALESCE(
        mqtt_action,
        CASE
            WHEN COALESCE(api_type, type) = 'drawer/open' THEN 'open'
            WHEN COALESCE(api_type, type) = 'printer/print' THEN 'print'
            ELSE ''
        END
    ),
    mqtt_payload = CASE
        WHEN mqtt_payload = '{}'::jsonb AND payload IS NOT NULL THEN
            jsonb_build_object(
                'action',
                CASE
                    WHEN COALESCE(api_type, type) = 'drawer/open' THEN 'open'
                    WHEN COALESCE(api_type, type) = 'printer/print' THEN 'print'
                    ELSE ''
                END
            ) || payload
        ELSE mqtt_payload
    END;

ALTER TABLE pos_agent_commands
    ALTER COLUMN api_type SET NOT NULL;

ALTER TABLE pos_agent_commands
    ALTER COLUMN mqtt_type SET NOT NULL;

ALTER TABLE pos_agent_commands
    ALTER COLUMN mqtt_action SET NOT NULL;
