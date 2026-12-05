import { checkTuning, tuningRequest, TUNING_TIMEOUT_MS, type TitleTuning, type TuningRequest } from "@ambientlight/core";
import { createAiClient } from "./ai.js";
export { asTitleTuning, checkTuning, type TitleTuning, type TuningRequest, TUNING_VERSION } from "@ambientlight/core";

export interface LookTuner {
  /** e.g. "Gemini (gemini-3.5-flash-lite)". */
  name: string;
  tune(request: TuningRequest, signal?: AbortSignal): Promise<TitleTuning>;
}

/** A tuner for the first AI provider whose key is in `env` (see `createAiClient`), or `undefined` without a key. */
export function createLookTuner(env: NodeJS.ProcessEnv, fetchFn: typeof fetch = fetch): LookTuner | undefined {
  const client = createAiClient(env, fetchFn);
  if (!client) return undefined;
  return {
    name: client.name,
    async tune(request, signal) {
      const content = await client.chatJson({
        ...tuningRequest(request),
        ...(signal ? { signal } : {}),
        timeoutMs: TUNING_TIMEOUT_MS,
      });
      return { ...checkTuning(content), by: client.name };
    },
  };
}
