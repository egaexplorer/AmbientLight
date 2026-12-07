import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { isBardiReply } from "../src/main/bardi-discovery";
import { encodeTuyaFrame } from "../src/main/tuya-frame";

const discoveryKey = createHash("md5").update("yGAdlopoPVldABfn").digest();
const id = "BardiTestDevice123";

test("finds only the requested Tuya 3.5 bulb in discovery replies", () => {
  const reply = (gwId: string, version: string, returnCode = Buffer.alloc(0)) =>
    encodeTuyaFrame(discoveryKey, 0, 0x25, Buffer.concat([returnCode, Buffer.from(JSON.stringify({ gwId, version }))]));
  assert.equal(isBardiReply(reply(id, "3.5"), id), true);
  assert.equal(isBardiReply(reply(id, "3.5", Buffer.alloc(4)), id), true);
  assert.equal(isBardiReply(reply("AnotherTuyaBulb123", "3.5"), id), false);
  assert.equal(isBardiReply(reply(id, "3.3"), id), false);
  const corrupt = reply(id, "3.5");
  corrupt[30] = corrupt[30]! ^ 1;
  assert.equal(isBardiReply(corrupt, id), false);
});
