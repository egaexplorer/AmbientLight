import assert from "node:assert/strict";
import { it } from "node:test";
import { type PilotState, wizPower } from "../src/index.js";
import { FakeSocket } from "./helpers.js";

it("verifies a mixed WiZ group by readback and writes only the power field", async () => {
  const [changed, unchanged, offline] = ["192.168.1.20", "192.168.1.21", "192.168.1.22"] as const;
  const original = { state: false, temp: 3400, dimming: 60 };
  const states = new Map<string, PilotState>([[changed, original], [unchanged, { state: false, sceneId: 4, dimming: 40 }]]);
  const sockets: FakeSocket[] = [];
  const open = async () => {
    const socket = new FakeSocket();
    sockets.push(socket);
    socket.responder = ({ address, message }) => {
      const { method, params } = JSON.parse(message);
      const state = states.get(address);
      if (!state) return;
      if (method === "setPilot" && address === changed) {
        states.set(address, { ...state, ...params });
        return; // Applied, but the acknowledgment was lost.
      }
      return [{ address, text: JSON.stringify({ method, result: method === "getPilot" ? state : { success: true } }) }];
    };
    return socket;
  };

  assert.deepEqual(await wizPower([changed, unchanged], open), [
    { host: changed, state: false }, { host: unchanged, state: false },
  ]);
  assert.ok(sockets[0]!.sent.every(({ message }) => JSON.parse(message).method === "getPilot"));
  const result = await wizPower([changed, unchanged, offline], open, true);
  assert.deepEqual(result, [
    { host: changed, state: true }, { host: unchanged, state: false }, { host: offline, state: null },
  ]);
  const writes = sockets[1]!.sent.map(({ message }) => JSON.parse(message)).filter(({ method }) => method === "setPilot");
  assert.deepEqual(writes.map(({ params }) => params), [{ state: true }, { state: true }, { state: true }]);
  assert.deepEqual(states.get(changed), { ...original, state: true });
  assert.ok(sockets.every((socket) => socket.closed && socket.listenerCount === 0));
});
