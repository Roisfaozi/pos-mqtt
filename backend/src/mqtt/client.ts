import mqtt, { type IClientOptions, type MqttClient } from "mqtt";
import { config } from "../config.ts";

export class MqttManager {
  private client: MqttClient | null = null;
  private connected = false;

  public start(onConnected?: () => Promise<void> | void): void {
    if (!config.mqtt.enabled) {
      console.log("MQTT disabled by configuration");
      return;
    }

    const options: IClientOptions = {
      clientId: config.mqtt.clientId,
      reconnectPeriod: 3_000,
    };

    if (config.mqtt.username) {
      options.username = config.mqtt.username;
    }

    if (config.mqtt.password) {
      options.password = config.mqtt.password;
    }

    this.client = mqtt.connect(config.mqtt.brokerUrl, options);

    this.client.on("connect", async () => {
      this.connected = true;
      console.log(`MQTT connected to ${config.mqtt.brokerUrl}`);
      if (onConnected) {
        await onConnected();
      }
    });

    this.client.on("reconnect", () => {
      console.log("MQTT reconnecting");
    });

    this.client.on("error", (error) => {
      console.error("MQTT error", error.message);
    });
  }

  public setMessageHandler(handler: (topic: string, payload: Buffer) => void): void {
    this.client?.removeAllListeners("message");
    this.client?.on("message", handler);
  }

  public async subscribe(topic: string): Promise<void> {
    if (!this.client) {
      throw new Error("MQTT client is not initialized");
    }

    await new Promise<void>((resolve, reject) => {
      this.client?.subscribe(topic, { qos: config.mqtt.qos }, (error) => {
        if (error) {
          reject(error);
          return;
        }

        console.log(`MQTT subscribed: ${topic}`);
        resolve();
      });
    });
  }

  public async publish(topic: string, payload: string): Promise<void> {
    if (!this.client || !this.connected) {
      throw new Error("MQTT client is not connected");
    }

    await new Promise<void>((resolve, reject) => {
      this.client?.publish(topic, payload, { qos: config.mqtt.qos }, (error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });
  }
}
