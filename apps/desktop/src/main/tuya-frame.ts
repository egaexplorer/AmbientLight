import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export const TUYA_HEADER_LENGTH = 18;
const IV = 12;
const TAG = 16;
const PREFIX = 0x6699;
const SUFFIX = 0x9966;

export function tuyaFrameLength(header: Buffer): number {
  const payload = header.readUInt32BE(14);
  if (header.readUInt32BE(0) !== PREFIX || payload < IV + TAG || payload > 32_768) {
    throw new Error("Invalid Tuya frame header");
  }
  return TUYA_HEADER_LENGTH + payload + 4;
}

export function encodeTuyaFrame(key: Buffer, sequence: number, command: number, data: Buffer): Buffer {
  const header = Buffer.alloc(TUYA_HEADER_LENGTH);
  header.writeUInt32BE(PREFIX);
  header.writeUInt32BE(sequence, 6);
  header.writeUInt32BE(command, 10);
  header.writeUInt32BE(IV + data.length + TAG, 14);
  const iv = randomBytes(IV);
  const cipher = createCipheriv("aes-128-gcm", key, iv);
  cipher.setAAD(header.subarray(4));
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  const suffix = Buffer.alloc(4);
  suffix.writeUInt32BE(SUFFIX);
  return Buffer.concat([header, iv, body, cipher.getAuthTag(), suffix]);
}

export function decodeTuyaFrame(key: Buffer, packet: Buffer): Buffer {
  const end = tuyaFrameLength(packet) - 4;
  if (packet.length !== end + 4 || packet.readUInt32BE(end) !== SUFFIX) throw new Error("Invalid Tuya frame length or suffix");
  const payload = TUYA_HEADER_LENGTH + IV;
  const decoder = createDecipheriv("aes-128-gcm", key, packet.subarray(TUYA_HEADER_LENGTH, payload));
  decoder.setAAD(packet.subarray(4, TUYA_HEADER_LENGTH));
  decoder.setAuthTag(packet.subarray(end - TAG, end));
  return Buffer.concat([decoder.update(packet.subarray(payload, end - TAG)), decoder.final()]);
}
