import { readJsonBody, jsonResponse } from "../../shared/json.ts";
import type { CreatePosCommandInput, PosCommandStatus } from "./types.ts";
import type { PosCommandService } from "./service.ts";

export function createPosCommandHttpHandlers(service: PosCommandService) {
  return {
    createCommand: async (request: Request, agentId: string): Promise<Response> => {
      const body = await readJsonBody<CreatePosCommandInput>(request);
      const data = await service.createCommand(agentId, body);
      return jsonResponse(data, 201);
    },
    listAgentCommands: async (agentId: string): Promise<Response> => {
      const data = await service.listCommandsByAgent(agentId);
      return jsonResponse(data);
    },
    getCommand: async (commandId: string): Promise<Response> => {
      const data = await service.getCommand(commandId);
      return jsonResponse(data);
    },
    listCommands: async (request: Request): Promise<Response> => {
      const url = new URL(request.url);
      const status = url.searchParams.get("status") as PosCommandStatus | null;
      const limit = url.searchParams.get("limit");
      const offset = url.searchParams.get("offset");

      const data = await service.listCommands({
        agentId: url.searchParams.get("agent_id") ?? undefined,
        status: status ?? undefined,
        limit: limit ? Number(limit) : undefined,
        offset: offset ? Number(offset) : undefined,
      });

      return jsonResponse(data);
    },
  };
}
