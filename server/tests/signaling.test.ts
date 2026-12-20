import { it, expect, afterEach } from "vitest";
import { io as connect, type Socket } from "socket.io-client";
import { createSignal, issueTurn } from "../src/signaling.js";
import type { AddressInfo } from "node:net";
import { once } from "node:events";

const servers: ReturnType<typeof createSignal>[] = [];
const sockets: Socket[] = [];
afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.close();
  for (const server of servers.splice(0)) await server.close();
});
async function peers() {
  const server = createSignal(0);
  servers.push(server);
  if (!server.httpServer.listening) await once(server.httpServer, "listening");
  const url =
    "http://127.0.0.1:" + (server.httpServer.address() as AddressInfo).port;
  const peer = async (limit: number) => {
    const socket = connect(url, { transports: ["websocket"] });
    sockets.push(socket);
    const success = new Promise<string>((resolve) =>
      socket.once("success", resolve),
    );
    socket.emit("register", limit);
    const id = await success;
    return { socket, id };
  };
  return Promise.all([peer(10), peer(4)]);
}
it("registers idempotently and negotiates the lower channel count", async () => {
  const [a, b] = await peers();
  const registered = new Promise<string>((resolve) =>
    a.socket.once("success", resolve),
  );
  a.socket.emit("register", 10);
  expect(await registered).toBe(a.id);
  const offered = new Promise<number>((resolve) =>
    b.socket.once("offer", (_, id: string, limit: number) =>
      resolve(id === a.id ? limit : 0),
    ),
  );
  a.socket.emit("offer", { type: "offer", sdp: "test" }, a.id, b.id);
  expect(await offered).toBe(4);
  const left = new Promise<void>((resolve) =>
    a.socket.once("expired", resolve),
  );
  b.socket.emit("leave");
  await left;
});
it("applies a changed channel limit on the next pairing without changing codes", async () => {
  const [a, b] = await peers();
  const registered = new Promise<string>((resolve) =>
    a.socket.once("success", resolve),
  );
  a.socket.emit("register", 2);
  expect(await registered).toBe(a.id);
  a.socket.emit("register", -1);
  const offered = new Promise<number>((resolve) =>
    b.socket.once("offer", (_, _id: string, limit: number) => resolve(limit)),
  );
  a.socket.emit("offer", { type: "offer", sdp: "test" }, a.id, b.id);
  expect(await offered).toBe(2);
});
it("only lists peers when both opt in and removes them when leaving", async () => {
  const [a, b] = await peers();
  const nearby = () =>
    new Promise<string[]>((resolve) => a.socket.once("nearby", resolve));
  const alone = nearby();
  a.socket.emit("discover", true);
  expect(await alone).toEqual([]);
  const together = nearby();
  b.socket.emit("discover", true);
  expect(await together).toEqual([b.id]);
  const gone = nearby();
  b.socket.emit("discover", false);
  expect(await gone).toEqual([]);
});
it("issues unique one-hour TURN credentials", () => {
  const ice = issueTurn("fixture", "example.invalid", 100000);
  expect(ice.username.split(":")[0]).toBe("3700");
  expect(ice.credential).not.toEqual(
    issueTurn("fixture", "example.invalid", 100000).credential,
  );
});
