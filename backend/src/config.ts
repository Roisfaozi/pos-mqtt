type AppConfig = {
  app: {
    port: number;
    env: string;
    apiKey: string;
  };
  db: {
    host: string;
    port: number;
    user: string;
    password: string;
    database: string;
    ssl: boolean;
  };
  mqtt: {
    enabled: boolean;
    brokerUrl: string;
    publicBrokerUrl: string;
    clientId: string;
    username?: string;
    password?: string;
    qos: 0 | 1 | 2;
    topicPrefix: string;
    agentUsername: string;
    agentPassword: string;
  };
  enrollmentTokenTtlHours: number;
};

function getEnv(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === "") {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function getNumberEnv(name: string, fallback?: number): number {
  const raw = process.env[name] ?? fallback?.toString();
  if (!raw) {
    throw new Error(`Missing required numeric environment variable: ${name}`);
  }

  const parsed = Number(raw);
  if (Number.isNaN(parsed)) {
    throw new Error(`Invalid numeric environment variable: ${name}`);
  }

  return parsed;
}

function getBooleanEnv(name: string, fallback = false): boolean {
  const raw = process.env[name];
  if (raw === undefined) {
    return fallback;
  }

  return raw.toLowerCase() === "true";
}

const qos = getNumberEnv("MQTT_QOS", 1);
if (qos !== 0 && qos !== 1 && qos !== 2) {
  throw new Error("MQTT_QOS must be 0, 1, or 2");
}

export const config: AppConfig = {
  app: {
    port: getNumberEnv("APP_PORT", 3000),
    env: getEnv("APP_ENV", "local"),
    apiKey: getEnv("APP_API_KEY", "dev-api-key"),
  },
  db: {
    host: getEnv("DB_HOST", "postgres"),
    port: getNumberEnv("DB_PORT", 5432),
    user: getEnv("DB_USER", "postgres"),
    password: getEnv("DB_PASSWORD", "postgres"),
    database: getEnv("DB_NAME", "pos_mqtt"),
    ssl: getBooleanEnv("DB_SSL", false),
  },
  mqtt: {
    enabled: getBooleanEnv("MQTT_ENABLED", true),
    brokerUrl: getEnv("MQTT_BROKER", "tcp://mosquitto:1883"),
    publicBrokerUrl: getEnv("MQTT_PUBLIC_BROKER", "tcp://localhost:1883"),
    clientId: getEnv("MQTT_CLIENT_ID", "pos-backend"),
    username: process.env.MQTT_USERNAME || undefined,
    password: process.env.MQTT_PASSWORD || undefined,
    qos,
    topicPrefix: getEnv("MQTT_TOPIC_PREFIX", "pos/v1"),
    agentUsername: getEnv("MQTT_AGENT_USERNAME", "pos_agent"),
    agentPassword: getEnv("MQTT_AGENT_PASSWORD", "pos_agent_password"),
  },
  enrollmentTokenTtlHours: getNumberEnv("ENROLLMENT_TOKEN_TTL_HOURS", 168),
};
