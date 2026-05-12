import { closePool } from "./db.ts";
import { handleUnknownError } from "./shared/json.ts";
import { config } from "./config.ts";
import { requireApiKey } from "./middleware/api-key.ts";
import { MqttManager } from "./mqtt/client.ts";
import { registerMqttSubscriptions } from "./mqtt/subscriber.ts";
import { PosAgentRepository } from "./modules/pos-agent/repository.ts";
import { PosAgentService } from "./modules/pos-agent/service.ts";
import { createPosAgentHttpHandlers } from "./modules/pos-agent/http.ts";
import { PosCommandRepository } from "./modules/pos-command/repository.ts";
import { PosCommandService } from "./modules/pos-command/service.ts";
import { createPosCommandHttpHandlers } from "./modules/pos-command/http.ts";

const posAgentRepository = new PosAgentRepository();
const posAgentService = new PosAgentService(posAgentRepository);
const mqttManager = config.mqtt.enabled ? new MqttManager() : null;
const posCommandRepository = new PosCommandRepository();
const posCommandService = new PosCommandService(posCommandRepository, posAgentService, mqttManager);

const posAgentHttp = createPosAgentHttpHandlers(posAgentService);
const posCommandHttp = createPosCommandHttpHandlers(posCommandService);

if (mqttManager) {
  mqttManager.start(async () => {
    await registerMqttSubscriptions({
      mqttManager,
      posCommandService,
      posAgentService,
    });
  });
}

function isApiRoute(pathname: string): boolean {
  return pathname.startsWith("/api/v1/");
}

function notFoundResponse(): Response {
  return Response.json(
    {
      error: {
        code: "NOT_FOUND",
        message: "Route not found",
      },
    },
    { status: 404 },
  );
}

function extractPathParams(pathname: string, pattern: RegExp): RegExpExecArray | null {
  return pattern.exec(pathname);
}

const server = Bun.serve({
  port: config.app.port,
  fetch: async (request) => {
    const url = new URL(request.url);
    const pathname = url.pathname;

    try {
      if (request.method === "GET" && pathname === "/health") {
        return Response.json({ status: "ok" });
      }

      if (request.method === "POST" && pathname === "/api/v1/pos-agents/enroll") {
        return posAgentHttp.enrollAgent(request);
      }

      if (isApiRoute(pathname)) {
        requireApiKey(request);
      }

      if (request.method === "POST" && pathname === "/api/v1/enrollment-tokens") {
        return posAgentHttp.createEnrollmentToken(request);
      }

      if (request.method === "GET" && pathname === "/api/v1/pos-agents") {
        return posAgentHttp.listAgents();
      }

      const agentDetailMatch = extractPathParams(pathname, /^\/api\/v1\/pos-agents\/([^/]+)$/);
      if (request.method === "GET" && agentDetailMatch) {
        return posAgentHttp.getAgent(decodeURIComponent(agentDetailMatch[1] ?? ""));
      }

      const agentCommandsMatch = extractPathParams(
        pathname,
        /^\/api\/v1\/pos-agents\/([^/]+)\/commands$/,
      );
      if (agentCommandsMatch) {
        const agentId = decodeURIComponent(agentCommandsMatch[1] ?? "");
        if (request.method === "POST") {
          return posCommandHttp.createCommand(request, agentId);
        }
        if (request.method === "GET") {
          return posCommandHttp.listAgentCommands(agentId);
        }
      }

      const commandDetailMatch = extractPathParams(pathname, /^\/api\/v1\/commands\/([^/]+)$/);
      if (request.method === "GET" && commandDetailMatch) {
        return posCommandHttp.getCommand(decodeURIComponent(commandDetailMatch[1] ?? ""));
      }

      if (request.method === "GET" && pathname === "/api/v1/commands") {
        return posCommandHttp.listCommands(request);
      }

      return notFoundResponse();
    } catch (error) {
      return handleUnknownError(error);
    }
  },
});

console.log(`HTTP server listening on port ${server.port}`);

const shutdown = async (): Promise<void> => {
  server.stop();
  await closePool();
};

process.on("SIGINT", () => {
  void shutdown();
});

process.on("SIGTERM", () => {
  void shutdown();
});
