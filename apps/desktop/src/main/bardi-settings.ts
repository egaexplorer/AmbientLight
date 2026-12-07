import fs from "node:fs";
import path from "node:path";
import { UserError } from "@ambientlight/node";
import { safeStorage } from "electron";
import type { BardiSetup } from "../shared/api";
import { checkBardiDescriptor, checkBardiSetup } from "./validate";

type StoredBulb = Omit<BardiSetup, "localKey"> & { encryptedKey: string };

export interface BardiSettings {
  readonly ip: string | undefined;
  readonly deviceId: string | undefined;
  load(): Promise<BardiSetup | undefined>;
  save(value: BardiSetup | null): Promise<void>;
}

function read(file: string): StoredBulb | undefined {
  if (!fs.existsSync(file)) return undefined;
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8")) as StoredBulb;
    if (typeof raw.encryptedKey !== "string" || raw.encryptedKey.length === 0) return undefined;
    return { ...checkBardiDescriptor(raw), encryptedKey: raw.encryptedKey };
  } catch {
    return undefined;
  }
}

export function bardiSettings(file: string): BardiSettings {
  let saved = read(file);
  return {
    get ip() { return saved?.ip; },
    get deviceId() { return saved?.deviceId; },
    async load() {
      if (!saved) return undefined;
      const { ip, deviceId, encryptedKey } = saved;
      try {
        const { result } = await safeStorage.decryptStringAsync(Buffer.from(encryptedKey, "base64"));
        return checkBardiSetup({ ip, deviceId, localKey: result })!;
      } catch {
        throw new UserError("Windows couldn't open the BARDI local key. Add the bulb again in Find bulbs.");
      }
    },
    async save(value) {
      if (value === null) {
        fs.rmSync(file, { force: true });
        saved = undefined;
        return;
      }
      if (!(await safeStorage.isAsyncEncryptionAvailable())) throw new UserError("Windows could not protect the BARDI local key.");
      const encryptedKey = (await safeStorage.encryptStringAsync(value.localKey)).toString("base64");
      const next = { ip: value.ip, deviceId: value.deviceId, encryptedKey };
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const temp = `${file}.tmp`;
      fs.writeFileSync(temp, JSON.stringify(next) + "\n", "utf8");
      fs.renameSync(temp, file);
      saved = next;
    },
  };
}
