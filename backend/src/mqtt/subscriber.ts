import {
  extractAgentIdFromTopic,
  resolveCommandAckWildcardTopic,
  resolveCommandResultWildcardTopic,
  resolvePresenceWildcardTopic,
} from "./topics.ts";
import type { MqttManager } from "./client.ts";
import type { PosCommandService } from "../modules/pos-command/service.ts";
import type { PosAgentService } from "../modules/pos-agent/service.ts";
import type { CommandAckPayload, CommandResultPayload } from "../modules/pos-command/types.ts";
import type { PresencePayload } from "../modules/pos-agent/types.ts";

type SubscriberDependencies = {
  mqttManager: MqttManager;
  posCommandService: PosCommandService;
  posAgentService: PosAgentService;
};

function parseJsonPayload(rawPayload: Buffer): unknown | null {
  try {
    return JSON.parse(rawPayload.toString("utf8")) as unknown;
  } catch (error) {
    console.error("Failed to parse MQTT payload JSON", error);
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function registerMqttSubscriptions({
  mqttManager,
  posCommandService,
  posAgentService,
}: SubscriberDependencies): Promise<void> {
  await mqttManager.subscribe(resolveCommandAckWildcardTopic());
  await mqttManager.subscribe(resolveCommandResultWildcardTopic());
  await mqttManager.subscribe(resolvePresenceWildcardTopic());

  // A single message listener keeps the MQTT flow centralized and easy to extend.
  mqttManager.setMessageHandler(async (topic, rawPayload) => {
    const payload = parseJsonPayload(rawPayload);
    if (!payload || !isRecord(payload)) {
      return;
    }

    const topicAgentId = extractAgentIdFromTopic(topic);

    try {
      if (topic.endsWith("/command-acks")) {
        await posCommandService.handleCommandAck(topicAgentId, payload as CommandAckPayload);
        return;
      }

      if (topic.endsWith("/command-results")) {
        await posCommandService.handleCommandResult(topicAgentId, payload as CommandResultPayload);
        return;
      }

      if (topic.endsWith("/presence")) {
        await posAgentService.handlePresence(topicAgentId, payload as PresencePayload);
      }
    } catch (error) {
      console.error(`Failed handling MQTT message from topic ${topic}`, error);
    }
  });
}
