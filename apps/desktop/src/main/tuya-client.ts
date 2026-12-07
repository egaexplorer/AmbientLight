import { createCipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Socket } from "node:net";
import { UserError } from "@ambientlight/node";
import { decodeTuyaFrame, encodeTuyaFrame, TUYA_HEADER_LENGTH, tuyaFrameLength } from "./tuya-frame";

const VERSION = Buffer.alloc(15);
VERSION.write("3.5");
const TIMEOUT = 1500;
const START_KEY = 3;
const KEY_CHALLENGE = 4;
const FINISH_KEY = 5;
const CONTROL = 13;
const STATE = 16;

export type DataPoints = Record<string, boolean | number | string>;

function mac(key: Buffer, data: Buffer): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

/** A single in-flight exchange with one authenticated Tuya 3.5 bulb. */
export class TuyaClient {
  private socket: Socket | undefined;
  private key: Buffer;
  private incoming: Buffer = Buffer.alloc(0);
  private sequence = 1;
  private pending: {
    command: number;
    timer: ReturnType<typeof setTimeout>;
    resolve(data: Buffer): void;
    reject(error: Error): void;
  } | undefined;

  constructor(readonly host: string, private readonly localKey: Buffer, private readonly port = 6668) {
    this.key = localKey;
  }

  async status(): Promise<DataPoints> {
    await this.connect();
    const body = await this.exchange(STATE, STATE, Buffer.from("{}"));
    const json = body.subarray(body.subarray(0, 3).equals(VERSION.subarray(0, 3)) ? VERSION.length : 0);
    const response = JSON.parse(json.toString("utf8")) as { dps?: DataPoints; data?: { dps?: DataPoints } };
    const points = response.data?.dps ?? response.dps;
    if (!points || typeof points !== "object" || Array.isArray(points)) throw this.problem("sent an invalid state");
    return points;
  }

  async set(points: DataPoints): Promise<void> {
    await this.connect();
    const request = { protocol: 5, t: Math.floor(Date.now() / 1000), data: { dps: points } };
    await this.exchange(CONTROL, CONTROL, Buffer.concat([VERSION, Buffer.from(JSON.stringify(request))]));
  }

  close(): void {
    this.disconnect(this.problem("disconnected"));
  }

  private async connect(): Promise<void> {
    if (this.socket) return;
    const socket = new Socket();
    this.socket = socket;
    this.key = this.localKey;
    this.sequence = 1;
    socket.setNoDelay();
    socket.on("data", (chunk) => {
      if (this.socket !== socket) return;
      try {
        this.receive(chunk);
      } catch {
        this.disconnect(this.problem("could not authenticate its reply"));
      }
    });
    socket.on("error", () => {
      if (this.socket === socket) this.disconnect(this.problem("could not be reached"));
    });
    socket.on("close", () => {
      if (this.socket === socket) this.disconnect(this.problem("disconnected"));
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => socket.destroy(this.problem("connection timed out")), TIMEOUT);
        socket.once("connect", () => { clearTimeout(timer); resolve(); });
        socket.once("close", () => { clearTimeout(timer); reject(this.problem("could not be reached")); });
        socket.connect(this.port, this.host);
      });
      const localNonce = randomBytes(16);
      const response = await this.exchange(START_KEY, KEY_CHALLENGE, localNonce);
      if (response.length < 48 || !timingSafeEqual(response.subarray(16, 48), mac(this.localKey, localNonce))) {
        throw this.problem("rejected the local key");
      }
      const remoteNonce = response.subarray(0, 16);
      socket.write(encodeTuyaFrame(this.localKey, this.sequence++, FINISH_KEY, mac(this.localKey, remoteNonce)));
      const mixed = Buffer.from(localNonce.map((byte, i) => byte ^ remoteNonce[i]!));
      const session = createCipheriv("aes-128-gcm", this.localKey, localNonce.subarray(0, 12));
      this.key = Buffer.concat([session.update(mixed), session.final()]);
    } catch (error) {
      this.close();
      throw error;
    }
  }

  private exchange(command: number, reply: number, data: Buffer): Promise<Buffer> {
    const socket = this.socket;
    if (!socket || this.pending) return Promise.reject(this.problem("connection is unavailable"));
    const packet = encodeTuyaFrame(this.key, this.sequence++, command, data);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.disconnect(this.problem("did not answer")), TIMEOUT);
      this.pending = { command: reply, timer, resolve, reject };
      socket.write(packet);
    });
  }

  private receive(chunk: Buffer): void {
    this.incoming = Buffer.concat([this.incoming, chunk]);
    while (this.incoming.length >= TUYA_HEADER_LENGTH) {
      const length = tuyaFrameLength(this.incoming);
      if (this.incoming.length < length) return;
      const packet = this.incoming.subarray(0, length);
      this.incoming = this.incoming.subarray(length);
      const pending = this.pending;
      // Tuya 3.5 uses its own response sequence and can also send unsolicited reports.
      if (!pending || packet.readUInt32BE(10) !== pending.command) continue;
      const data = decodeTuyaFrame(this.key, packet);
      const status = data.readUInt32BE(0);
      clearTimeout(pending.timer);
      this.pending = undefined;
      if (status !== 0) pending.reject(this.problem(`rejected the command (${status})`));
      else pending.resolve(data.subarray(4));
    }
  }

  private disconnect(error: Error): void {
    const socket = this.socket;
    this.socket = undefined;
    this.incoming = Buffer.alloc(0);
    if (this.pending) {
      clearTimeout(this.pending.timer);
      this.pending.reject(error);
      this.pending = undefined;
    }
    socket?.destroy();
  }

  private problem(detail: string): UserError {
    return new UserError(`BARDI bulb at ${this.host} ${detail}.`);
  }
}
