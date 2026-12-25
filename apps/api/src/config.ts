import { z } from "zod";

const configSchema = z.object({
  API_HOST: z.enum(["127.0.0.1", "::1"]).default("127.0.0.1"),
  API_PORT: z.coerce.number().int().min(1024).max(65535).default(4100),
});

export type AppConfig = {
  host: "127.0.0.1" | "::1";
  port: number;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Invalid API configuration for: ${fields}`);
  }

  return { host: result.data.API_HOST, port: result.data.API_PORT };
}
