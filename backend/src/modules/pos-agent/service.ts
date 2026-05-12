import { config } from "../../config.ts";
import { badRequest, notFound } from "../../shared/errors.ts";
import { generateEnrollmentToken, hashSecret } from "../../shared/id.ts";
import {
  resolveAgentCommandAcksTopic,
  resolveAgentCommandsTopic,
  resolveAgentCommandResultsTopic,
  resolveAgentPresenceTopic,
} from "../../mqtt/topics.ts";
import type { PosAgentRepository } from "./repository.ts";
import type {
  CreateEnrollmentTokenInput,
  EnrollAgentInput,
  PresencePayload,
  PosAgentStatus,
} from "./types.ts";

const POC_HARDCODED_ENROLLMENT_TOKEN = "TOKEN-KASIR-01";

export class PosAgentService {
  constructor(private readonly repository: PosAgentRepository) {}

  public async createEnrollmentToken(input: CreateEnrollmentTokenInput): Promise<{
    agent_id: string | null;
    token: string;
    expires_at: string;
  }> {
    const expiresInHours = input.expires_in_hours ?? config.enrollmentTokenTtlHours;
    if (expiresInHours <= 0) {
      throw badRequest("INVALID_EXPIRES_IN_HOURS", "expires_in_hours must be greater than 0");
    }

    const token = generateEnrollmentToken();
    const tokenHash = hashSecret(token);
    const expiresAt = new Date(Date.now() + expiresInHours * 60 * 60 * 1000);

    const record = await this.repository.createEnrollmentToken({
      tokenHash,
      input,
      expiresAt,
    });

    return {
      agent_id: record.agent_id,
      token,
      expires_at: record.expires_at.toISOString(),
    };
  }

  public async enrollAgent(input: EnrollAgentInput): Promise<{
    agent_id: string;
    mqtt: {
      enabled: boolean;
      broker_url: string;
      client_id: string;
      username: string;
      password: string;
      qos: number;
      topics: {
        commands: string;
        command_acks: string;
        command_results: string;
        presence: string;
      };
    };
  }> {
    if (!input.agent_id || !input.enrollment_token) {
      throw badRequest("INVALID_ENROLLMENT_REQUEST", "agent_id and enrollment_token are required");
    }

    const isPocHardcodedToken = input.enrollment_token === POC_HARDCODED_ENROLLMENT_TOKEN;
    const tokenHash = hashSecret(input.enrollment_token);
    const token = isPocHardcodedToken
      ? null
      : await this.repository.findEnrollmentTokenByHash(tokenHash);

    if (!isPocHardcodedToken && !token) {
      throw badRequest("INVALID_ENROLLMENT_TOKEN", "Enrollment token is invalid");
    }

    if (token?.agent_id && token.agent_id !== input.agent_id) {
      throw badRequest("AGENT_ID_MISMATCH", "Enrollment token is not valid for this agent_id");
    }

    if (token?.used_at) {
      throw badRequest("ENROLLMENT_TOKEN_USED", "Enrollment token has already been used");
    }

    if (token && token.expires_at.getTime() < Date.now()) {
      throw badRequest("ENROLLMENT_TOKEN_EXPIRED", "Enrollment token has expired");
    }

    const mqttClientId = `pos-agent-${input.agent_id}`;
    const mqttUsername = config.mqtt.agentUsername;
    const mqttPasswordHash = hashSecret(config.mqtt.agentPassword);

    await this.repository.upsertAgent({
      agentId: input.agent_id,
      outletId: input.outlet_id ?? token?.outlet_id ?? undefined,
      terminalId: input.terminal_id ?? token?.terminal_id ?? undefined,
      deviceName: input.device_name,
      hostname: input.hostname,
      os: input.os,
      mqttClientId,
      mqttUsername,
      mqttPasswordHash,
    });

    if (token) {
      await this.repository.markEnrollmentTokenUsed(token.id);
    }

    return {
      agent_id: input.agent_id,
      mqtt: {
        enabled: config.mqtt.enabled,
        broker_url: config.mqtt.publicBrokerUrl,
        client_id: mqttClientId,
        username: mqttUsername,
        password: config.mqtt.agentPassword,
        qos: config.mqtt.qos,
        topics: {
          commands: resolveAgentCommandsTopic(input.agent_id),
          command_acks: resolveAgentCommandAcksTopic(input.agent_id),
          command_results: resolveAgentCommandResultsTopic(input.agent_id),
          presence: resolveAgentPresenceTopic(input.agent_id),
        },
      },
    };
  }

  public async listAgents() {
    const records = await this.repository.listAgents();
    return records.map((record) => this.toAgentResponse(record));
  }

  public async getAgent(agentId: string) {
    const record = await this.repository.findAgentByAgentId(agentId);
    if (!record) {
      throw notFound("POS agent not found");
    }

    return this.toAgentResponse(record);
  }

  public async ensureAgentExists(agentId: string) {
    const record = await this.repository.findAgentByAgentId(agentId);
    if (!record) {
      throw notFound("POS agent not found");
    }

    return record;
  }

  public async handlePresence(
    topicAgentId: string | null,
    payload: PresencePayload,
  ): Promise<void> {
    const agentId = payload.agent_id || topicAgentId;
    if (!agentId) {
      console.warn("Presence payload missing agent_id");
      return;
    }

    const agent = await this.repository.findAgentByAgentId(agentId);
    if (!agent) {
      console.warn(`Presence received for unknown agent: ${agentId}`);
      return;
    }

    const status = this.normalizePresenceStatus(payload.status);
    const timestamp = payload.timestamp ? new Date(payload.timestamp) : new Date();
    await this.repository.updatePresence(
      agentId,
      status,
      Number.isNaN(timestamp.getTime()) ? new Date() : timestamp,
    );
  }

  private normalizePresenceStatus(status?: string): PosAgentStatus {
    if (status === "offline") {
      return "offline";
    }

    return "online";
  }

  private toAgentResponse(
    record: Awaited<ReturnType<PosAgentRepository["findAgentByAgentId"]>> extends infer T
      ? Exclude<T, null>
      : never,
  ) {
    return {
      agent_id: record.agent_id,
      outlet_id: record.outlet_id,
      terminal_id: record.terminal_id,
      device_name: record.device_name,
      hostname: record.hostname,
      os: record.os,
      mqtt_client_id: record.mqtt_client_id,
      mqtt_username: record.mqtt_username,
      status: record.status,
      last_seen_at: record.last_seen_at?.toISOString() ?? null,
      enrolled_at: record.enrolled_at?.toISOString() ?? null,
      created_at: record.created_at.toISOString(),
      updated_at: record.updated_at.toISOString(),
    };
  }
}
