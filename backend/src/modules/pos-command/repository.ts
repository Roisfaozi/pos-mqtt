import { query } from "../../db.ts";
import type {
  CommandAckStatus,
  CommandResultStatus,
  MqttCommandAction,
  MqttCommandType,
  PosAgentCommandRecord,
  PosCommandStatus,
  PosCommandType,
} from "./types.ts";

type CommandListFilters = {
  agentId?: string;
  status?: PosCommandStatus;
  limit: number;
  offset: number;
};

export class PosCommandRepository {
  public async createCommand(params: {
    commandId: string;
    agentId: string;
    apiType: PosCommandType;
    mqttType: MqttCommandType;
    mqttAction: MqttCommandAction;
    payload: Record<string, unknown>;
    mqttPayload: Record<string, unknown>;
  }): Promise<PosAgentCommandRecord> {
    const result = await query<PosAgentCommandRecord>(
      `
        INSERT INTO pos_agent_commands (
          command_id,
          agent_id,
          api_type,
          mqtt_type,
          mqtt_action,
          payload,
          mqtt_payload,
          status,
          issued_at,
          updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, 'pending', NOW(), NOW())
        RETURNING *
      `,
      [
        params.commandId,
        params.agentId,
        params.apiType,
        params.mqttType,
        params.mqttAction,
        JSON.stringify(params.payload),
        JSON.stringify(params.mqttPayload),
      ],
    );

    return result.rows[0]!;
  }

  public async markCommandSent(commandId: string): Promise<PosAgentCommandRecord> {
    const result = await query<PosAgentCommandRecord>(
      `
        UPDATE pos_agent_commands
        SET status = 'sent', sent_at = NOW(), updated_at = NOW()
        WHERE command_id = $1
        RETURNING *
      `,
      [commandId],
    );

    return result.rows[0]!;
  }

  public async markCommandFailedToSend(commandId: string): Promise<PosAgentCommandRecord> {
    const result = await query<PosAgentCommandRecord>(
      `
        UPDATE pos_agent_commands
        SET status = 'failed_to_send', updated_at = NOW()
        WHERE command_id = $1
        RETURNING *
      `,
      [commandId],
    );

    return result.rows[0]!;
  }

  public async findCommandByCommandId(commandId: string): Promise<PosAgentCommandRecord | null> {
    const result = await query<PosAgentCommandRecord>(
      `SELECT * FROM pos_agent_commands WHERE command_id = $1 LIMIT 1`,
      [commandId],
    );

    return result.rows[0] ?? null;
  }

  public async listCommands(filters: CommandListFilters): Promise<PosAgentCommandRecord[]> {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filters.agentId) {
      params.push(filters.agentId);
      conditions.push(`agent_id = $${params.length}`);
    }

    if (filters.status) {
      params.push(filters.status);
      conditions.push(`status = $${params.length}`);
    }

    params.push(filters.limit);
    const limitIndex = params.length;
    params.push(filters.offset);
    const offsetIndex = params.length;

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const result = await query<PosAgentCommandRecord>(
      `
        SELECT *
        FROM pos_agent_commands
        ${whereClause}
        ORDER BY created_at DESC
        LIMIT $${limitIndex}
        OFFSET $${offsetIndex}
      `,
      params,
    );

    return result.rows;
  }

  public async listCommandsByAgent(agentId: string): Promise<PosAgentCommandRecord[]> {
    const result = await query<PosAgentCommandRecord>(
      `
        SELECT *
        FROM pos_agent_commands
        WHERE agent_id = $1
        ORDER BY created_at DESC
      `,
      [agentId],
    );

    return result.rows;
  }

  public async applyAck(params: {
    commandId: string;
    status: CommandAckStatus;
    message: string | null;
    timestamp: Date;
  }): Promise<PosAgentCommandRecord | null> {
    const nextStatus = params.status === "accepted" ? "accepted" : "rejected";
    const result = await query<PosAgentCommandRecord>(
      `
        UPDATE pos_agent_commands
        SET
          status = $2,
          ack_status = $2,
          ack_message = $3,
          acknowledged_at = $4,
          updated_at = NOW()
        WHERE command_id = $1
          AND status NOT IN ('succeeded', 'failed')
        RETURNING *
      `,
      [params.commandId, nextStatus, params.message, params.timestamp],
    );

    return result.rows[0] ?? null;
  }

  public async applyResult(params: {
    commandId: string;
    status: CommandResultStatus;
    output: Record<string, unknown> | null;
    error: Record<string, unknown> | null;
    timestamp: Date;
  }): Promise<PosAgentCommandRecord | null> {
    const nextStatus = params.status === "succeeded" ? "succeeded" : "failed";
    const result = await query<PosAgentCommandRecord>(
      `
        UPDATE pos_agent_commands
        SET
          status = $2,
          result_status = $2,
          result_output = $3::jsonb,
          result_error = $4::jsonb,
          completed_at = $5,
          updated_at = NOW()
        WHERE command_id = $1
        RETURNING *
      `,
      [
        params.commandId,
        nextStatus,
        JSON.stringify(params.output),
        JSON.stringify(params.error),
        params.timestamp,
      ],
    );

    return result.rows[0] ?? null;
  }
}
