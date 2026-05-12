import { createHash, randomUUID } from "node:crypto";

export function generateCommandId(): string {
  return `cmd-${randomUUID()}`;
}

export function generateEnrollmentToken(): string {
  return randomUUID();
}

export function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}
