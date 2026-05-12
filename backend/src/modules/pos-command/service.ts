import { badRequest, notFound } from "../../shared/errors.ts";
import { generateCommandId } from "../../shared/id.ts";
import { publishCommandMessage } from "../../mqtt/publisher.ts";
import type { MqttManager } from "../../mqtt/client.ts";
import type { PosAgentService } from "../pos-agent/service.ts";
import type { PosCommandRepository } from "./repository.ts";
import type {
  CommandAckPayload,
  CommandEnvelope,
  CommandResultPayload,
  CreatePosCommandInput,
  DrawerOpenPayload,
  NormalizedCommand,
  PosAgentCommandRecord,
  PosCommandStatus,
  PrinterPrintPayload,
} from "./types.ts";

export class PosCommandService {
  constructor(
    private readonly repository: PosCommandRepository,
    private readonly posAgentService: PosAgentService,
    private readonly mqttManager: MqttManager | null,
  ) {}

  public async createCommand(agentId: string, input: CreatePosCommandInput) {
    await this.posAgentService.ensureAgentExists(agentId);
    const normalizedCommand = this.normalizeCommandInput(input);
    const commandId = generateCommandId();

    const command = await this.repository.createCommand({
      commandId,
      agentId,
      apiType: normalizedCommand.apiType,
      mqttType: normalizedCommand.mqttType,
      mqttAction: normalizedCommand.mqttAction,
      payload: normalizedCommand.apiPayload,
      mqttPayload: normalizedCommand.mqttPayload,
    });

    if (!this.mqttManager) {
      return this.toResponse(await this.repository.markCommandFailedToSend(command.command_id));
    }

    const envelope: CommandEnvelope = {
      command_id: command.command_id,
      agent_id: command.agent_id,
      type: command.mqtt_type,
      payload: command.mqtt_payload,
      issued_at: command.issued_at.toISOString(),
    };

    try {
      await publishCommandMessage(this.mqttManager, envelope);
      const sentCommand = await this.repository.markCommandSent(command.command_id);
      return this.toResponse(sentCommand);
    } catch (error) {
      console.error(`Failed to publish command ${command.command_id}`, error);
      const failedCommand = await this.repository.markCommandFailedToSend(command.command_id);
      return this.toResponse(failedCommand);
    }
  }

  public async listCommandsByAgent(agentId: string) {
    await this.posAgentService.ensureAgentExists(agentId);
    const rows = await this.repository.listCommandsByAgent(agentId);
    return rows.map((row) => this.toResponse(row));
  }

  public async listCommands(filters: {
    agentId?: string;
    status?: PosCommandStatus;
    limit?: number;
    offset?: number;
  }) {
    const limit = filters.limit && filters.limit > 0 ? Math.min(filters.limit, 100) : 20;
    const offset = filters.offset && filters.offset >= 0 ? filters.offset : 0;

    const rows = await this.repository.listCommands({
      agentId: filters.agentId,
      status: filters.status,
      limit,
      offset,
    });

    return rows.map((row) => this.toResponse(row));
  }

  public async getCommand(commandId: string) {
    const row = await this.repository.findCommandByCommandId(commandId);
    if (!row) {
      throw notFound("Command not found");
    }

    return this.toResponse(row);
  }

  public async handleCommandAck(
    topicAgentId: string | null,
    payload: CommandAckPayload,
  ): Promise<void> {
    const commandId = payload.command_id;
    if (!commandId) {
      console.warn("ACK payload missing command_id");
      return;
    }

    if (payload.status !== "accepted" && payload.status !== "rejected") {
      console.warn(`ACK payload has invalid status for command ${commandId}`);
      return;
    }

    const command = await this.repository.findCommandByCommandId(commandId);
    if (!command) {
      console.warn(`ACK received for unknown command: ${commandId}`);
      return;
    }

    const payloadAgentId = payload.agent_id || topicAgentId;
    if (payloadAgentId && payloadAgentId !== command.agent_id) {
      console.warn(`ACK agent_id mismatch for command ${commandId}`);
      return;
    }

    const timestamp = this.resolveTimestamp(payload.timestamp);
    await this.repository.applyAck({
      commandId,
      status: payload.status,
      message: payload.message ?? null,
      timestamp,
    });
  }

  public async handleCommandResult(
    topicAgentId: string | null,
    payload: CommandResultPayload,
  ): Promise<void> {
    const commandId = payload.command_id;
    if (!commandId) {
      console.warn("RESULT payload missing command_id");
      return;
    }

    if (payload.status !== "succeeded" && payload.status !== "failed") {
      console.warn(`RESULT payload has invalid status for command ${commandId}`);
      return;
    }

    const command = await this.repository.findCommandByCommandId(commandId);
    if (!command) {
      console.warn(`RESULT received for unknown command: ${commandId}`);
      return;
    }

    const payloadAgentId = payload.agent_id || topicAgentId;
    if (payloadAgentId && payloadAgentId !== command.agent_id) {
      console.warn(`RESULT agent_id mismatch for command ${commandId}`);
      return;
    }

    const timestamp = this.resolveTimestamp(payload.timestamp);
    await this.repository.applyResult({
      commandId,
      status: payload.status,
      output: payload.output ?? null,
      error: payload.error ?? null,
      timestamp,
    });
  }

  private normalizeCommandInput(input: CreatePosCommandInput): NormalizedCommand {
    if (!input || !input.type || typeof input.payload !== "object" || input.payload === null) {
      throw badRequest("INVALID_COMMAND_REQUEST", "type and payload are required");
    }

    switch (input.type) {
      case "drawer/open":
        return this.normalizeDrawerOpenCommand(input.payload as DrawerOpenPayload);
      case "printer/print":
        return this.normalizePrinterPrintCommand(input.payload as PrinterPrintPayload);
      default:
        throw badRequest("INVALID_COMMAND_TYPE", "Unsupported command type");
    }
  }

  private normalizeDrawerOpenCommand(payload: DrawerOpenPayload): NormalizedCommand {
    const validated: DrawerOpenPayload = {};

    if (payload.printer_name !== undefined) {
      if (typeof payload.printer_name !== "string" || payload.printer_name.trim() === "") {
        throw badRequest("INVALID_PRINTER_NAME", "printer_name must be a non-empty string");
      }
      validated.printer_name = payload.printer_name;
    }

    if (payload.pulse_pin !== undefined) {
      this.assertNumber("pulse_pin", payload.pulse_pin);
      validated.pulse_pin = payload.pulse_pin;
    }

    if (payload.pulse_on_ms !== undefined) {
      this.assertNumber("pulse_on_ms", payload.pulse_on_ms);
      validated.pulse_on_ms = payload.pulse_on_ms;
    }

    if (payload.pulse_off_ms !== undefined) {
      this.assertNumber("pulse_off_ms", payload.pulse_off_ms);
      validated.pulse_off_ms = payload.pulse_off_ms;
    }

    const apiPayload = validated as Record<string, unknown>;
    return {
      apiType: "drawer/open",
      mqttType: "drawer",
      mqttAction: "open",
      apiPayload,
      mqttPayload: {
        action: "open",
        ...apiPayload,
      },
    };
  }

  private normalizePrinterPrintCommand(payload: PrinterPrintPayload): NormalizedCommand {
    if (!payload.content || typeof payload.content !== "object") {
      throw badRequest("INVALID_PRINT_CONTENT", "payload.content is required");
    }

    const copies = payload.copies ?? 1;
    this.assertNumber("copies", copies);

    const validated: PrinterPrintPayload = {
      copies,
      content: payload.content,
    };

    if (payload.printer_name !== undefined) {
      if (typeof payload.printer_name !== "string" || payload.printer_name.trim() === "") {
        throw badRequest("INVALID_PRINTER_NAME", "printer_name must be a non-empty string");
      }
      validated.printer_name = payload.printer_name;
    }

    const apiPayload = validated as Record<string, unknown>;
    return {
      apiType: "printer/print",
      mqttType: "printer",
      mqttAction: "print",
      apiPayload,
      mqttPayload: {
        action: "print",
        ...apiPayload,
      },
    };
  }

  private assertNumber(field: string, value: unknown): void {
    if (typeof value !== "number" || Number.isNaN(value)) {
      throw badRequest("INVALID_NUMBER_FIELD", `${field} must be a valid number`);
    }
  }

  private resolveTimestamp(value?: string): Date {
    if (!value) {
      return new Date();
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return new Date();
    }

    return date;
  }

  private toResponse(command: PosAgentCommandRecord) {
    return {
      command_id: command.command_id,
      agent_id: command.agent_id,
      type: command.api_type,
      api_type: command.api_type,
      mqtt_type: command.mqtt_type,
      mqtt_action: command.mqtt_action,
      status: command.status,
      ack_status: command.ack_status,
      ack_message: command.ack_message,
      result_status: command.result_status,
      result_output: command.result_output,
      result_error: command.result_error,
      payload: command.payload,
      mqtt_payload: command.mqtt_payload,
      issued_at: command.issued_at.toISOString(),
      sent_at: command.sent_at?.toISOString() ?? null,
      acknowledged_at: command.acknowledged_at?.toISOString() ?? null,
      completed_at: command.completed_at?.toISOString() ?? null,
      created_at: command.created_at.toISOString(),
      updated_at: command.updated_at.toISOString(),
    };
  }
}
