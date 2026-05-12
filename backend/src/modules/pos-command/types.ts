export type PosCommandType = "drawer/open" | "printer/print";
export type MqttCommandType = "drawer" | "printer";
export type MqttCommandAction = "open" | "print";

export type PosCommandStatus =
  | "pending"
  | "failed_to_send"
  | "sent"
  | "accepted"
  | "rejected"
  | "succeeded"
  | "failed";

export type DrawerOpenPayload = {
  printer_name?: string;
  pulse_pin?: number;
  pulse_on_ms?: number;
  pulse_off_ms?: number;
};

export type PrinterPrintItem = {
  name: string;
  qty: number;
  price: number;
  subtotal: number;
};

export type PrinterPrintContent = {
  store_name: string;
  transaction_no: string;
  cashier: string;
  items: PrinterPrintItem[];
  total: number;
  paid: number;
  change: number;
  footer?: string;
};

export type PrinterPrintPayload = {
  printer_name?: string;
  copies?: number;
  content: PrinterPrintContent;
};

export type CreatePosCommandInput = {
  type: PosCommandType;
  payload: DrawerOpenPayload | PrinterPrintPayload;
};

export type CommandAckStatus = "accepted" | "rejected";
export type CommandResultStatus = "succeeded" | "failed";

export type PosAgentCommandRecord = {
  id: number;
  command_id: string;
  agent_id: string;
  api_type: PosCommandType;
  mqtt_type: MqttCommandType;
  mqtt_action: MqttCommandAction;
  payload: Record<string, unknown>;
  mqtt_payload: Record<string, unknown>;
  status: PosCommandStatus;
  ack_status: CommandAckStatus | null;
  ack_message: string | null;
  result_status: CommandResultStatus | null;
  result_output: Record<string, unknown> | null;
  result_error: Record<string, unknown> | null;
  issued_at: Date;
  sent_at: Date | null;
  acknowledged_at: Date | null;
  completed_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

export type CommandEnvelope = {
  command_id: string;
  agent_id: string;
  type: MqttCommandType;
  payload: Record<string, unknown>;
  issued_at: string;
};

export type NormalizedCommand = {
  apiType: PosCommandType;
  mqttType: MqttCommandType;
  mqttAction: MqttCommandAction;
  apiPayload: Record<string, unknown>;
  mqttPayload: Record<string, unknown>;
};

export type CommandAckPayload = {
  command_id?: string;
  agent_id?: string;
  status?: CommandAckStatus;
  message?: string;
  timestamp?: string;
};

export type CommandResultPayload = {
  command_id?: string;
  agent_id?: string;
  status?: CommandResultStatus;
  output?: Record<string, unknown> | null;
  error?: Record<string, unknown> | null;
  timestamp?: string;
};
