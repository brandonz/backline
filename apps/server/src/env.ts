import { z } from "zod";

const EnvironmentSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    HOST: z.string().min(1).default("0.0.0.0"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    CORS_ORIGIN: z.string().trim().min(1).optional(),
    REDIS_URL: z.string().url().optional(),
    PARTY_IDLE_TTL_MS: z.coerce.number().int().positive().default(60 * 60 * 1000),
    CLEANUP_INTERVAL_MS: z.coerce.number().int().positive().default(60 * 1000),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info")
  })
  .transform((env, context) => {
    const corsOrigin = parseCorsOrigin(env.CORS_ORIGIN, env.NODE_ENV);
    if (typeof corsOrigin === "string") {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["CORS_ORIGIN"], message: corsOrigin });
      return z.NEVER;
    }
    return { ...env, CORS_ORIGIN: corsOrigin };
  });

/** `true` allows any origin; otherwise the exact list of allowed origins. */
export type CorsOrigin = true | string[];

export type Environment = z.infer<typeof EnvironmentSchema>;

export function loadEnvironment(input: NodeJS.ProcessEnv = process.env): Environment {
  return EnvironmentSchema.parse(input);
}

// Returns the parsed policy, or an error message.
function parseCorsOrigin(value: string | undefined, nodeEnv: Environment["NODE_ENV"]): CorsOrigin | string {
  const production = nodeEnv === "production";
  if (value === undefined) {
    return production ? "is required in production: set a comma-separated list of allowed origins" : true;
  }
  const origins = value
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  if (origins.includes("*")) {
    if (production) return "must not be * in production: list the allowed origins explicitly";
    if (origins.length > 1) return "cannot combine * with explicit origins";
    return true;
  }
  if (origins.length === 0) return "must list at least one origin";
  for (const origin of origins) {
    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      return `has an invalid origin: ${origin}`;
    }
    if (url.origin !== origin) {
      return `has an invalid origin: ${origin} (use scheme://host[:port] with no path or trailing slash)`;
    }
  }
  return origins;
}
