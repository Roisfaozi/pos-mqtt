DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_name = 'pos_agent_commands'
          AND column_name = 'type'
    ) THEN
        ALTER TABLE pos_agent_commands
            DROP COLUMN type;
    END IF;
END $$;
