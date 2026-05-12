import { config } from "../config.ts";
import { unauthorized } from "../shared/errors.ts";

export function requireApiKey(request: Request): void {
  const apiKey = request.headers.get("X-API-Key");
  if (!apiKey || apiKey !== config.app.apiKey) {
    throw unauthorized("Invalid API key");
  }
}
