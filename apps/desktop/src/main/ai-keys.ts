import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { AI_PROVIDERS, type AiProvider, createLookTuner, type LookTuner, UserError } from "@ambientlight/node";
import type { AiKeyStatus } from "../shared/api";

interface KeyEncryption {
  isAsyncEncryptionAvailable(): Promise<boolean>;
  encryptStringAsync(key: string): Promise<Buffer>;
  decryptStringAsync(bytes: Buffer): Promise<{ result: string }>;
}

function checkKey(value: unknown): string {
  const key = typeof value === "string" ? value.trim() : "";
  if (!/^[!-~]{1,4096}$/.test(key)) throw new UserError("Enter a valid API key.");
  return key;
}

export function aiKeys(dir: string, env: NodeJS.ProcessEnv, encryption: KeyEncryption, send: typeof fetch = fetch) {
  const fileFor = (provider: AiProvider) => path.join(dir, `${provider.key}.bin`);
  const savedProviders = () => AI_PROVIDERS.filter((provider) => fs.existsSync(fileFor(provider)));
  const environmentProvider = () => AI_PROVIDERS.find(({ key }) => env[key]?.trim());
  let saving = false;

  function status(): AiKeyStatus {
    const saved = savedProviders();
    const first = saved[0];
    const fallback = first ? undefined : environmentProvider();
    return {
      saved: saved.map(({ name }) => name),
      active: first ? { provider: first.name, source: "saved" }
        : fallback ? { provider: fallback.name, source: "environment" } : null,
    };
  }

  return {
    status,
    async save(providerName: unknown, value: unknown): Promise<AiKeyStatus> {
      const provider = AI_PROVIDERS.find(({ name }) => name === providerName);
      if (!provider) throw new UserError("Choose Gemini or Groq.");
      const key = value === null ? null : checkKey(value);
      if (saving) throw new UserError("Wait for the current key update to finish.");
      saving = true;
      try {
        const file = fileFor(provider);
        if (key === null) {
          fs.rmSync(file, { force: true });
        } else {
          if (!(await encryption.isAsyncEncryptionAvailable())) {
            throw new UserError("Windows could not protect the API key.");
          }
          const encrypted = await encryption.encryptStringAsync(key);
          fs.mkdirSync(dir, { recursive: true });
          const temp = `${file}.${randomUUID()}.tmp`;
          try {
            fs.writeFileSync(temp, encrypted, { flag: "wx" });
            fs.renameSync(temp, file);
          } finally {
            fs.rmSync(temp, { force: true });
          }
        }
      } catch (error) {
        if (error instanceof UserError) throw error;
        throw new UserError(key === null ? "Couldn't remove the API key." : "Couldn't save the API key.");
      } finally {
        saving = false;
      }
      return status();
    },
    tuner(): LookTuner | undefined {
      const provider = savedProviders()[0];
      if (!provider) return createLookTuner(env, send);
      return {
        name: `${provider.name} (${provider.model})`,
        async tune(request, signal) {
          let key: string;
          try {
            const { result } = await encryption.decryptStringAsync(fs.readFileSync(fileFor(provider)));
            key = checkKey(result);
          } catch {
            throw new UserError(`Windows couldn't open the saved ${provider.name} key. Replace it in AI setup.`);
          }
          return createLookTuner({ [provider.key]: key }, send)!.tune(request, signal);
        },
      };
    },
  };
}
