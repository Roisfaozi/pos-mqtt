import { query } from "../../db.ts";
import type {
  CreateEnrollmentTokenInput,
  EnrollmentTokenRecord,
  PosAgentRecord,
  PosAgentStatus,
} from "./types.ts";

export class PosAgentRepository {
  public async createEnrollmentToken(params: {
    tokenHash: string;
    input: CreateEnrollmentTokenInput;
    expiresAt: Date;
  }): Promise<EnrollmentTokenRecord> {
    const result = await query<EnrollmentTokenRecord>(
      `
        INSERT INTO pos_agent_enrollment_tokens (
          token_hash,
          agent_id,
          outlet_id,
          terminal_id,
          description,
          expires_at
        )
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING *
      `,
      [
        params.tokenHash,
        params.input.agent_id ?? null,
        params.input.outlet_id ?? null,
        params.input.terminal_id ?? null,
        params.input.description ?? null,
        params.expiresAt,
      ],
    );

    return result.rows[0]!;
  }

  public async findEnrollmentTokenByHash(tokenHash: string): Promise<EnrollmentTokenRecord | null> {
    const result = await query<EnrollmentTokenRecord>(
      `SELECT * FROM pos_agent_enrollment_tokens WHERE token_hash = $1 LIMIT 1`,
      [tokenHash],
    );

    return result.rows[0] ?? null;
  }

  public async markEnrollmentTokenUsed(id: number): Promise<void> {
    await query(
      `UPDATE pos_agent_enrollment_tokens SET used_at = NOW() WHERE id = $1`,
      [id],
    );
  }

  public async upsertAgent(params: {
    agentId: string;
    outletId?: string;
    terminalId?: string;
    deviceName?: string;
    hostname?: string;
    os?: string;
    mqttClientId: string;
    mqttUsername: string;
    mqttPasswordHash: string;
  }): Promise<PosAgentRecord> {
    const result = await query<PosAgentRecord>(
      `
        INSERT INTO pos_agents (
          agent_id,
          outlet_id,
          terminal_id,
          device_name,
          hostname,
          os,
          mqtt_client_id,
          mqtt_username,
          mqtt_password_hash,
          status,
          enrolled_at,
          updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'registered', NOW(), NOW())
        ON CONFLICT (agent_id)
        DO UPDATE SET
          outlet_id = EXCLUDED.outlet_id,
          terminal_id = EXCLUDED.terminal_id,
          device_name = EXCLUDED.device_name,
          hostname = EXCLUDED.hostname,
          os = EXCLUDED.os,
          mqtt_client_id = EXCLUDED.mqtt_client_id,
          mqtt_username = EXCLUDED.mqtt_username,
          mqtt_password_hash = EXCLUDED.mqtt_password_hash,
          enrolled_at = NOW(),
          updated_at = NOW()
        RETURNING *
      `,
      [
        params.agentId,
        params.outletId ?? null,
        params.terminalId ?? null,
        params.deviceName ?? null,
        params.hostname ?? null,
        params.os ?? null,
        params.mqttClientId,
        params.mqttUsername,
        params.mqttPasswordHash,
      ],
    );

    return result.rows[0]!;
  }

  public async listAgents(): Promise<PosAgentRecord[]> {
    const result = await query<PosAgentRecord>(
      `SELECT * FROM pos_agents ORDER BY created_at DESC`,
    );
    return result.rows;
  }

  public async findAgentByAgentId(agentId: string): Promise<PosAgentRecord | null> {
    const result = await query<PosAgentRecord>(
      `SELECT * FROM pos_agents WHERE agent_id = $1 LIMIT 1`,
      [agentId],
    );

    return result.rows[0] ?? null;
  }

  public async updatePresence(agentId: string, status: PosAgentStatus, timestamp: Date): Promise<void> {
    await query(
      `
        UPDATE pos_agents
        SET status = $2, last_seen_at = $3, updated_at = NOW()
        WHERE agent_id = $1
      `,
      [agentId, status, timestamp],
    );
  }
}
