export type PosAgentStatus = "registered" | "online" | "offline";

export type PosAgentRecord = {
  id: number;
  agent_id: string;
  outlet_id: string | null;
  terminal_id: string | null;
  device_name: string | null;
  hostname: string | null;
  os: string | null;
  mqtt_client_id: string | null;
  mqtt_username: string | null;
  mqtt_password_hash: string | null;
  status: PosAgentStatus;
  last_seen_at: Date | null;
  enrolled_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

export type EnrollmentTokenRecord = {
  id: number;
  token_hash: string;
  agent_id: string | null;
  outlet_id: string | null;
  terminal_id: string | null;
  description: string | null;
  expires_at: Date;
  used_at: Date | null;
  created_at: Date;
};

export type CreateEnrollmentTokenInput = {
  agent_id?: string;
  outlet_id?: string;
  terminal_id?: string;
  description?: string;
  expires_in_hours?: number;
};

export type EnrollAgentInput = {
  agent_id: string;
  enrollment_token: string;
  outlet_id?: string;
  terminal_id?: string;
  device_name?: string;
  hostname?: string;
  os?: string;
};

export type PresencePayload = {
  agent_id?: string;
  status?: "online" | "offline";
  timestamp?: string;
};
