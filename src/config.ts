export type WebhookConfig = {
  secret: string;
  url: string | null;
  port: number;
};

export type AiConfig = {
  baseUrl: string;
  apiKey: string;
  model: string;
};

export type AppConfig = {
  botToken: string;
  databaseUrl: string;
  webhook: WebhookConfig | null;
  ai: AiConfig | null;
};

const defaultAiBaseUrl = "https://generativelanguage.googleapis.com/v1beta/openai/";
const aiModels: Record<string, string> = {
  "api.groq.com": "qwen/qwen3.8-27b",
  "generativelanguage.googleapis.com": "gemini-2.5-flash-lite",
};

export function maintenanceFrom(env: NodeJS.ProcessEnv): boolean {
  return env.MAINTENANCE === "1";
}

const secretPattern = /^[A-Za-z0-9_-]{1,256}$/;

export function readConfig(env: NodeJS.ProcessEnv): AppConfig {
  const botToken = env.BOT_TOKEN?.trim() ?? "";
  const databaseUrl = env.DATABASE_URL?.trim() ?? "";
  if (botToken === "") throw new Error("BOT_TOKEN is required");
  if (databaseUrl === "") throw new Error("DATABASE_URL is required");

  const apiKey = env.AI_API_KEY?.trim() ?? "";
  const baseUrl = aiBaseUrl(env.AI_BASE_URL);
  const ai: AiConfig | null =
    apiKey === "" ? null : { apiKey, model: aiModel(baseUrl, env.AI_MODEL), baseUrl };

  const secret = env.WEBHOOK_SECRET?.trim() ?? "";
  const rawUrl = env.WEBHOOK_URL?.trim() ?? "";
  if (secret === "" && rawUrl === "") return { botToken, databaseUrl, webhook: null, ai };
  if (secret === "") throw new Error("WEBHOOK_SECRET is required");
  if (!secretPattern.test(secret)) {
    throw new Error("WEBHOOK_SECRET must be 1-256 letters, digits, underscores, or hyphens");
  }

  return {
    botToken,
    databaseUrl,
    webhook: { secret, url: rawUrl === "" ? null : webhookUrl(rawUrl), port: portFrom(env.PORT) },
    ai,
  };
}

function aiBaseUrl(value: string | undefined): string {
  const raw = value?.trim() ?? "";
  if (raw === "") return defaultAiBaseUrl;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("AI_BASE_URL must be an https URL ending with /");
  }
  if (url.protocol !== "https:" || !raw.endsWith("/")) {
    throw new Error("AI_BASE_URL must be an https URL ending with /");
  }
  return raw;
}

function aiModel(baseUrl: string, value: string | undefined): string {
  const explicit = value?.trim() ?? "";
  if (explicit !== "") return explicit;
  const preset = aiModels[new URL(baseUrl).hostname];
  if (preset) return preset;
  throw new Error("AI_MODEL is required for this AI_BASE_URL");
}

function portFrom(value: string | undefined): number {
  const raw = value?.trim() || "8080";
  if (!/^\d+$/.test(raw)) throw new Error("PORT must be a number");
  const port = Number(raw);
  if (port < 1 || port > 65535) throw new Error("PORT must be a number");
  return port;
}

function webhookUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("WEBHOOK_URL must be an https URL");
  }
  if (url.protocol !== "https:") throw new Error("WEBHOOK_URL must be an https URL");
  url.pathname = "/telegram";
  url.search = "";
  url.hash = "";
  return url.toString();
}
