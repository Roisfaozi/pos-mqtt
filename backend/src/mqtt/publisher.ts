import { resolveAgentCommandsTopic } from "./topics.ts";
import type { MqttManager } from "./client.ts";
import type { CommandEnvelope } from "../modules/pos-command/types.ts";

export async function publishCommandMessage(
  mqttManager: MqttManager,
  command: CommandEnvelope,
): Promise<void> {
  const topic = resolveAgentCommandsTopic(command.agent_id);
  await mqttManager.publish(topic, JSON.stringify(command));
}
