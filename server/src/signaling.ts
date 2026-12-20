import {
  setInterval,
  clearInterval,
  setTimeout,
  clearTimeout,
} from "node:timers";
import { Server, type Socket } from "socket.io";
import { randomBytes, createHmac } from "node:crypto";
import { generateId } from "./utils.js";

interface Client {
  socket: Socket;
  id: string;
  limit: number;
  address: string;
  discover: boolean;
  peer?: Client;
  caller?: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

export function issueTurn(secret: string, domain: string, now = Date.now()) {
  const username =
    Math.floor(now / 1000) + 3600 + ":" + randomBytes(12).toString("hex");
  const credential = createHmac("sha1", secret)
    .update(username)
    .digest("base64");
  return { urls: "turn:" + domain + ":3478", username, credential };
}

function validSDP(
  value: unknown,
  type: "offer" | "answer",
): value is RTCSessionDescriptionInit {
  return (
    !!value &&
    typeof value === "object" &&
    "type" in value &&
    value.type === type &&
    "sdp" in value &&
    typeof value.sdp === "string" &&
    value.sdp.length > 0 &&
    value.sdp.length <= 32768
  );
}
function validCandidate(value: unknown): value is RTCIceCandidateInit {
  return (
    !!value &&
    typeof value === "object" &&
    "candidate" in value &&
    typeof value.candidate === "string" &&
    value.candidate.length < 2048
  );
}
export function createSignal(port: number) {
  const allowed = process.env.ALLOWED_ORIGINS?.split(",")
    .map((v) => v.trim())
    .filter(Boolean);
  const io = new Server(port, {
    cors: {
      origin: allowed?.length ? allowed : true,
      methods: ["GET", "POST"],
    },
    allowRequest: (req, done) =>
      done(
        null,
        !allowed?.length ||
          (!!req.headers.origin && allowed.includes(req.headers.origin)),
      ),
    maxHttpBufferSize: 65536,
    perMessageDeflate: false,
  });
  const clients = new Map<string, Client>();
  const pools = new Map<
    string,
    {
      connections: number;
      since: number;
      registrations: number;
      offers: number;
    }
  >();
  const sweep = setInterval(() => {
    for (const [key, p] of pools)
      if (!p.connections && Date.now() - p.since >= 60000) pools.delete(key);
  }, 60000);
  sweep.unref();
  io.httpServer.once("close", () => clearInterval(sweep));
  function release(c: Client) {
    clearTimeout(c.timer);
    if (c.peer) {
      clearTimeout(c.peer.timer);
      c.peer.peer = undefined;
      c.peer = undefined;
    }
  }
  function refresh(address: string) {
    const visible = Array.from(clients.values()).filter(
      (c) => c.address === address && c.discover,
    );
    for (const c of visible)
      c.socket.emit(
        "nearby",
        visible
          .filter((peer) => peer !== c)
          .slice(0, 16)
          .map((peer) => peer.id),
      );
  }
  io.on("connection", (socket) => {
    const header = socket.handshake.headers["x-real-ip"];
    const address =
      process.env.TRUST_PROXY === "1" && typeof header === "string"
        ? header
        : socket.handshake.address;
    const pool = pools.get(address) ?? {
      connections: 0,
      since: Date.now(),
      registrations: 0,
      offers: 0,
    };
    if (pool.connections >= 64) {
      socket.disconnect(true);
      return;
    }
    pool.connections++;
    pools.set(address, pool);
    let client: Client | undefined;
    let start = Date.now(),
      count = 0,
      lastIce = 0,
      lastDiscovery = 0;
    const registrationTimer = setTimeout(() => {
      if (!client) socket.disconnect(true);
    }, 12000);
    socket.use((_, next) => {
      const now = Date.now();
      if (now - pool.since >= 60000) {
        pool.since = now;
        pool.offers = pool.registrations = 0;
      }
      if (now - start >= 10000) {
        start = now;
        count = 0;
      }
      if (++count > 180) {
        socket.disconnect(true);
        return;
      }
      next();
    });
    function ice() {
      const { TURN_SECRET, TURN_DOMAIN } = process.env;
      if (
        client &&
        TURN_SECRET &&
        TURN_DOMAIN &&
        Date.now() - lastIce > 30000
      ) {
        lastIce = Date.now();
        socket.emit("ice", issueTurn(TURN_SECRET, TURN_DOMAIN));
      }
    }
    socket.on("ice", ice);
    socket.on("register", (limit: unknown) => {
      if (
        typeof limit !== "number" ||
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 16
      ) {
        if (!client) socket.disconnect(true);
        return;
      }
      if (client) {
        if (!client.peer) client.limit = limit;
        socket.emit("success", client.id);
        return;
      }
      if (++pool.registrations > 120 || clients.size >= 50000) {
        socket.disconnect(true);
        return;
      }
      clearTimeout(registrationTimer);
      const id = generateId(clients);
      client = { id, socket, address, limit, discover: false };
      clients.set(id, client);
      ice();
      socket.emit("success", id);
    });
    socket.on("discover", (enabled: unknown) => {
      if (
        !client ||
        typeof enabled !== "boolean" ||
        enabled === client.discover ||
        (enabled && Date.now() - lastDiscovery < 1500)
      )
        return;
      lastDiscovery = Date.now();
      client.discover = enabled;
      if (!enabled) socket.emit("nearby", []);
      refresh(address);
    });
    socket.on("offer", (sdp: unknown, source: unknown, target: unknown) => {
      if (
        !client ||
        source !== client.id ||
        typeof target !== "string" ||
        !validSDP(sdp, "offer") ||
        ++pool.offers > 40
      )
        return;
      const other = clients.get(target);
      if (
        !other ||
        other === client ||
        (client.peer && client.peer !== other) ||
        (other.peer && other.peer !== client)
      ) {
        socket.emit("error", "unavailable");
        return;
      }
      const current = client;
      current.peer = other;
      other.peer = current;
      current.caller = true;
      other.caller = false;
      clearTimeout(current.timer);
      current.timer = setTimeout(() => {
        if (current.peer === other) {
          release(current);
          socket.emit("error", "timeout");
          other.socket.emit("expired");
        }
      }, 30000);
      other.socket.emit(
        "offer",
        { type: "offer", sdp: sdp.sdp },
        current.id,
        Math.min(current.limit, other.limit),
      );
    });
    socket.on("answer", (sdp: unknown, source: unknown, target: unknown) => {
      if (
        !client?.peer ||
        client.caller ||
        source !== client.id ||
        target !== client.peer.id ||
        !validSDP(sdp, "answer")
      )
        return;
      clearTimeout(client.peer.timer);
      client.peer.socket.emit(
        "answer",
        { type: "answer", sdp: sdp.sdp },
        client.id,
        Math.min(client.limit, client.peer.limit),
      );
    });
    socket.on("candidate", (candidate: unknown, target: unknown) => {
      if (
        !client?.peer ||
        target !== client.peer.id ||
        !validCandidate(candidate)
      )
        return;
      const {
        candidate: value,
        sdpMid,
        sdpMLineIndex,
        usernameFragment,
      } = candidate;
      if (
        (sdpMid != null && typeof sdpMid !== "string") ||
        (sdpMLineIndex != null && !Number.isInteger(sdpMLineIndex)) ||
        (usernameFragment != null && typeof usernameFragment !== "string")
      )
        return;
      client.peer.socket.emit(
        "candidate",
        { candidate: value, sdpMid, sdpMLineIndex, usernameFragment },
        client.id,
      );
    });
    socket.on("leave", () => {
      if (!client?.peer) return;
      const peer = client.peer;
      release(client);
      peer.socket.emit("expired");
    });
    socket.on("disconnect", () => {
      clearTimeout(registrationTimer);
      pool.connections--;
      if (!client) return;
      clients.delete(client.id);
      release(client);
      if (client.discover) refresh(address);
    });
  });
  return io;
}
