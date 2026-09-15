import { z } from "zod";

const EnvironmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().min(1).default("0.0.0.0"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  CORS_ORIGIN: z.string().min(1).default("*"),
  REDIS_URL: z.string().url().optional(),
  PARTY_IDLE_TTL_MS: z.coerce.number().int().positive().default(60 * 60 * 1000),
  CLEANUP_INTERVAL_MS: z.coerce.number().int().positive().default(60 * 1000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info")
});

export type Environment = z.infer<typeof EnvironmentSchema>;

export function loadEnvironment(input: NodeJS.ProcessEnv = process.env): Environment {
  return EnvironmentSchema.parse(input);
}
