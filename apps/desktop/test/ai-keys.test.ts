import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { it, type TestContext } from "node:test";
import { FILM_LOOKS } from "@ambientlight/core";
import { lookForTitle } from "@ambientlight/node";
import { aiKeys } from "../src/main/ai-keys.js";

const title = "Agak Laen";
const summary = "Agak Laen is a 2024 Indonesian horror comedy film. Four friends run a ghost house.";
const wiki: typeof fetch = async () => Response.json({ query: { pages: [{ index: 1, title, extract: summary }] } });
const request = { kind: "film", title, genres: "horror comedy", summary, lookName: "comedy", look: FILM_LOOKS.comedy } as const;
const fakeEncryption = {
  isAsyncEncryptionAvailable: async () => true,
  encryptStringAsync: async (key: string) => Buffer.from(Buffer.from(key).toString("hex")),
  decryptStringAsync: async (bytes: Buffer) => ({ result: Buffer.from(bytes.toString(), "hex").toString() }),
};

function fixture(t: TestContext, env: NodeJS.ProcessEnv = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ambientlight-ai-keys-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, "keys");
  const cache = path.join(root, "cache");
  const requests: Array<{ authorization: string | null; body: string }> = [];
  const send: typeof fetch = async (_url, init) => {
    requests.push({ authorization: new Headers(init?.headers).get("authorization"), body: String(init?.body) });
    return Response.json({ choices: [{ message: { content: JSON.stringify({
      brightness: "dimmer", warmth: "same", vividness: "same", reason: "The friends work in a dark ghost house.",
    }) } }] });
  };
  const open = (encryption = fakeEncryption, fetchFn = send) => aiKeys(dir, env, encryption, fetchFn);
  return { open, requests, dir, cache };
}

it("persists encrypted keys, uses them on a title search, and falls back after removal", async (t) => {
  const { open, requests, dir, cache } = fixture(t, { GEMINI_API_KEY: "legacy-key" });
  const keys = open();
  assert.deepEqual(await keys.save("Groq", "  saved-groq  "), {
    saved: ["Groq"], active: { provider: "Groq", source: "saved" },
  });
  assert.equal(requests.length, 0);
  assert.ok(!fs.readFileSync(path.join(dir, "GROQ_API_KEY.bin")).includes("saved-groq"));

  const reopened = open();
  const look = await lookForTitle("film", title, wiki, cache, reopened.tuner());
  assert.match(look.tuning?.by ?? "", /^Groq/);
  assert.equal(requests[0]?.authorization, "Bearer saved-groq");
  assert.ok(!requests[0]?.body.includes("saved-groq"));

  await reopened.save("Gemini", "first-gemini");
  assert.deepEqual((await reopened.save("Gemini", "replacement-gemini")).active, { provider: "Gemini", source: "saved" });
  await reopened.tuner()!.tune(request);
  assert.equal(requests[1]?.authorization, "Bearer replacement-gemini");
  assert.equal((await reopened.save("Gemini", null)).active?.provider, "Groq");
  assert.deepEqual(await reopened.save("Groq", null), {
    saved: [], active: { provider: "Gemini", source: "environment" },
  });
  assert.deepEqual(fs.readdirSync(dir), []);
  await reopened.tuner()!.tune(request);
  assert.equal(requests[2]?.authorization, "Bearer legacy-key");
});

it("rejects invalid input and preserves the old key when encryption fails", async (t) => {
  const { open, requests } = fixture(t);
  const keys = open();
  await assert.rejects(keys.save("invalid-provider", "fake-key"), /Choose Gemini or Groq/);
  await assert.rejects(keys.save("Gemini", "invalid\nsecret"), /^UserError: Enter a valid API key\.$/);
  assert.deepEqual(keys.status(), { saved: [], active: null });
  assert.equal(keys.tuner(), undefined);

  await keys.save("Gemini", "saved-gemini");
  const unavailable = open({ ...fakeEncryption, isAsyncEncryptionAvailable: async () => false });
  await assert.rejects(unavailable.save("Gemini", "new-gemini"), /Windows could not protect the API key/);
  const broken = open({
    ...fakeEncryption,
    async encryptStringAsync(key) { throw new Error(key); },
  });
  await assert.rejects(broken.save("Gemini", "new-gemini"), /^UserError: Couldn't save the API key\.$/);
  await keys.tuner()!.tune(request);
  assert.equal(requests[0]?.authorization, "Bearer saved-gemini");
});

it("keeps the genre look when the saved key can't be decrypted or the provider rejects it", async (t) => {
  const { open, requests, cache } = fixture(t);
  const keys = open();
  await keys.save("Gemini", "saved-gemini");
  const broken = open({
    ...fakeEncryption,
    async decryptStringAsync() { throw new Error("saved-gemini"); },
  });
  const unreadable = await lookForTitle("film", title, wiki, cache, broken.tuner());
  assert.deepEqual(unreadable.look, FILM_LOOKS.comedy);
  assert.equal(unreadable.aiError, "Windows couldn't open the saved Gemini key. Replace it in AI setup.");
  assert.equal(requests.length, 0);

  const rejected = open(fakeEncryption, async () => new Response("Invalid key saved-gemini", { status: 401 }));
  const invalid = await lookForTitle("film", title, wiki, cache, rejected.tuner());
  assert.deepEqual(invalid.look, FILM_LOOKS.comedy);
  assert.match(invalid.aiError ?? "", /^Gemini HTTP 401/);
  assert.ok(!invalid.aiError?.includes("saved-gemini"));
});
