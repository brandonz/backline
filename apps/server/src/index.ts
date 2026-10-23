import cors from "@fastify/cors";
import { InMemoryPartyStore, RedisPartyStore, createBacklineServer } from "@backline/server-sdk";
import Fastify from "fastify";
import { Redis } from "ioredis";
import { Server as SocketIOServer } from "socket.io";
import { loadEnvFile } from "node:process";
import { loadEnvironment } from "./env.js";
import { game } from "./game.js";

try {
  loadEnvFile(new URL("../.env", import.meta.url));
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
}
const env = loadEnvironment();
const app = Fastify({ logger: { level: env.LOG_LEVEL } });

// Requests without an Origin header (native apps, health checks) are not
// subject to CORS and are allowed either way.
await app.register(cors, {
  origin: env.CORS_ORIGIN
});

const io = new SocketIOServer(app.server, {
  cors: {
    origin: env.CORS_ORIGIN,
    methods: ["GET", "POST"]
  }
});

const redis = env.REDIS_URL ? new Redis(env.REDIS_URL) : undefined;
const store = redis
  ? new RedisPartyStore({
      get: (key) => redis.get(key),
      set: (key, value, ...args) => (args[0] === "NX" ? redis.set(key, value, "NX") : redis.set(key, value)),
      del: (...keys) => redis.del(...keys),
      zadd: (key, score, member) => redis.zadd(key, score, member),
      zrem: (key, member) => redis.zrem(key, member),
      zrangebyscore: (key, min, max) => redis.zrangebyscore(key, min, max),
      mget: (...keys) => redis.mget(...keys)
    })
  : new InMemoryPartyStore();
const backline = createBacklineServer({
  io,
  store,
  game,
  partyIdleTtlMs: env.PARTY_IDLE_TTL_MS,
  cleanupIntervalMs: env.CLEANUP_INTERVAL_MS,
  onError: (error) => app.log.error({ err: error }, "Backline operation failed")
});

app.get("/health", async () => ({ status: "ok" }));

const shutdown = async (signal: string): Promise<void> => {
  app.log.info({ signal }, "shutting down");
  backline.stop();
  await io.close();
  await app.close();
  if (redis) {
    await redis.quit();
  }
};

process.once("SIGINT", () => {
  void shutdown("SIGINT");
});
process.once("SIGTERM", () => {
  void shutdown("SIGTERM");
});

await app.listen({ host: env.HOST, port: env.PORT });
