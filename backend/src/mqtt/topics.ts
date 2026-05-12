import { config } from "../config.ts";

function baseAgentTopic(agentId: string): string {
  return `${config.mqtt.topicPrefix}/agents/${agentId}`;
}

export function resolveAgentCommandsTopic(agentId: string): string {
  return `${baseAgentTopic(agentId)}/commands`;
}

export function resolveAgentCommandAcksTopic(agentId: string): string {
  return `${baseAgentTopic(agentId)}/command-acks`;
}

export function resolveAgentCommandResultsTopic(agentId: string): string {
  return `${baseAgentTopic(agentId)}/command-results`;
}

export function resolveAgentPresenceTopic(agentId: string): string {
  return `${baseAgentTopic(agentId)}/presence`;
}

export function resolveCommandAckWildcardTopic(): string {
  return `${config.mqtt.topicPrefix}/agents/+/command-acks`;
}

export function resolveCommandResultWildcardTopic(): string {
  return `${config.mqtt.topicPrefix}/agents/+/command-results`;
}

export function resolvePresenceWildcardTopic(): string {
  return `${config.mqtt.topicPrefix}/agents/+/presence`;
}

export function extractAgentIdFromTopic(topic: string): string | null {
  const prefix = `${config.mqtt.topicPrefix}/agents/`;
  if (!topic.startsWith(prefix)) {
    return null;
  }

  const remainder = topic.slice(prefix.length);
  const segments = remainder.split("/");
  return segments[0] || null;
}
