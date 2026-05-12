import { readJsonBody, jsonResponse } from "../../shared/json.ts";
import type { CreateEnrollmentTokenInput, EnrollAgentInput } from "./types.ts";
import type { PosAgentService } from "./service.ts";

export function createPosAgentHttpHandlers(service: PosAgentService) {
  return {
    createEnrollmentToken: async (request: Request): Promise<Response> => {
      const body = await readJsonBody<CreateEnrollmentTokenInput>(request);
      const data = await service.createEnrollmentToken(body);
      return jsonResponse(data, 201);
    },
    enrollAgent: async (request: Request): Promise<Response> => {
      const body = await readJsonBody<EnrollAgentInput>(request);
      const data = await service.enrollAgent(body);
      return jsonResponse(data, 200);
    },
    listAgents: async (): Promise<Response> => {
      const data = await service.listAgents();
      return jsonResponse(data);
    },
    getAgent: async (agentId: string): Promise<Response> => {
      const data = await service.getAgent(agentId);
      return jsonResponse(data);
    },
  };
}
