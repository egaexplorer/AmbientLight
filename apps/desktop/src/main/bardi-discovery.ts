import { createHash } from "node:crypto";
import { createSocket, type Socket } from "node:dgram";
import { networkInterfaces } from "node:os";
import { subnetBroadcast, UserError } from "@ambientlight/node";
import { decodeTuyaFrame, encodeTuyaFrame } from "./tuya-frame";

// Tuya 3.5 discovery uses a shared protocol key. Control still requires the bulb's local key.
const DISCOVERY_KEY = createHash("md5").update("yGAdlopoPVldABfn").digest();
const DISCOVERY_PORT = 7000;

export function isBardiReply(packet: Buffer, deviceId: string): boolean {
  try {
    const decoded = decodeTuyaFrame(DISCOVERY_KEY, packet);
    const offset = decoded[0] === 0x7b ? 0 : 4;
    const info = JSON.parse(decoded.subarray(offset).toString("utf8").replace(/\0+$/, "")) as {
      gwId?: string;
      version?: string;
    };
    return info.gwId === deviceId && String(info.version) === "3.5";
  } catch {
    return false;
  }
}

/** Solicit Tuya announcements on each local subnet and return just the requested bulb's sender address. */
export async function findBardiIp(deviceId: string): Promise<string | null> {
  const routes = Object.values(networkInterfaces()).flatMap((infos) => (infos ?? []).flatMap((info) => {
    if (info.family !== "IPv4" || info.internal || info.netmask === "255.255.255.255") return [];
    return [{ address: info.address, broadcast: subnetBroadcast(info.address, info.netmask) }];
  }));
  if (routes.length === 0) throw new UserError("Connect this PC to the bulb’s local network before searching.");

  return new Promise((resolve, reject) => {
    const app = createSocket({ type: "udp4", reuseAddr: true });
    const older = createSocket({ type: "udp4", reuseAddr: true });
    const bound = new Set<Socket>();
    let done = false;
    const timeout = setTimeout(() => finish(null), 6000);
    const retry = setInterval(probe, 2000);

    function finish(ip: string | null, error?: Error): void {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      clearInterval(retry);
      for (const socket of bound) socket.close();
      if (error) reject(error);
      else resolve(ip);
    }

    function probe(): void {
      if (!bound.has(app) || done) return;
      for (const { address, broadcast } of routes) {
        const request = Buffer.from(JSON.stringify({ from: "app", ip: address }));
        app.send(encodeTuyaFrame(DISCOVERY_KEY, 0, 0x25, request), DISCOVERY_PORT, broadcast, () => {});
      }
    }

    for (const [socket, port] of [[app, DISCOVERY_PORT], [older, 6667]] as const) {
      socket.on("message", (packet, peer) => {
        if (isBardiReply(packet, deviceId)) finish(peer.address);
      });
      socket.on("error", () => {
        if (socket === app) finish(null, new UserError("Couldn't open the BARDI discovery port. Close other Tuya scanners and try again."));
      });
      socket.once("listening", () => {
        if (done) { socket.close(); return; }
        bound.add(socket);
        if (socket === app) {
          socket.setBroadcast(true);
          probe();
        }
      });
      socket.bind(port, "0.0.0.0");
    }
  });
}
