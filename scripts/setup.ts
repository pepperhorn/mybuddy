import { z } from "zod";
import { createTelegramClient, readTelegramConfig, type SendMessage } from "../src/telegram/client";

type Deps = {
  botToken?: string;
  webhookSecret?: string;
  request: (url: string, options: RequestInit) => Promise<Response>;
  send: SendMessage;
};

const infoSchema = z.object({ url: z.string(), allowed_updates: z.array(z.string()).optional() });
const allowedUpdates = ["message", "callback_query"];

function validateTarget(target: string): void {
  const parsed = URL.parse(target);
  if (!parsed || parsed.protocol !== "https:" || parsed.username || parsed.password ||
      parsed.hash || /\s/.test(target)) {
    throw new Error("Expected an HTTPS webhook URL");
  }
}

export async function setupWebhook(args: string[], deps: Deps) {
  if (args.length !== 1) throw new Error("Usage: bun scripts/setup.ts <webhook-url>|--remove");
  const [target] = args;
  const remove = target === "--remove";
  if (!remove) validateTarget(target);
  const { botToken, webhookSecret, request, send } = deps;
  if (!botToken || !/^\d+:[\w-]+$/.test(botToken)) throw new Error("Missing or invalid TELEGRAM_BOT_TOKEN");
  if (!remove && (!webhookSecret || !/^[a-zA-Z0-9_-]{1,256}$/.test(webhookSecret))) {
    throw new Error("Missing or invalid MYBUDDY_WEBHOOK_SECRET");
  }

  async function telegram<T>(method: string, body: object, schema: z.ZodType<T>): Promise<T> {
    try {
      const response = await request(`https://api.telegram.org/bot${botToken}/${method}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error();
      return z.object({ ok: z.literal(true), result: schema }).parse(await response.json()).result;
    } catch {
      throw new Error(`Telegram ${method} failed`);
    }
  }

  if (remove) {
    await telegram("deleteWebhook", {}, z.literal(true));
    const info = await telegram("getWebhookInfo", {}, infoSchema);
    if (info.url !== "") throw new Error("Telegram webhook removal could not be verified");
    return { registered: false };
  }

  await telegram("setWebhook", { url: target, allowed_updates: allowedUpdates, secret_token: webhookSecret }, z.literal(true));
  const info = await telegram("getWebhookInfo", {}, infoSchema);
  const registeredUpdates = info.allowed_updates ?? [];
  if (info.url !== target || registeredUpdates.length !== allowedUpdates.length ||
      !allowedUpdates.every((update) => registeredUpdates.includes(update))) {
    throw new Error("Telegram webhook registration could not be verified");
  }
  try {
    const { messageId } = await send("Mybuddy webhook setup test. Send /status to verify that your update reaches Mybuddy.");
    return { registered: true, messageId };
  } catch {
    throw new Error("Telegram webhook registered, but the test message failed");
  }
}

if (import.meta.main) {
  try {
    const args = Bun.argv.slice(2);
    const request: Deps["request"] = (url, options) => fetch(url, options);
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const client = createTelegramClient(request, () => botToken);
    const output = await setupWebhook(args, {
      botToken,
      webhookSecret: args[0] === "--remove" ? undefined : process.env.MYBUDDY_WEBHOOK_SECRET,
      request: async (url, options) => {
        // Validate local chat configuration before replacing a webhook.
        if (url.endsWith("/setWebhook")) readTelegramConfig();
        return request(url, options);
      },
      send: client,
    });
    console.log(JSON.stringify(output));
  } catch (error) {
    console.log(JSON.stringify({ error: error instanceof Error ? error.message : "Webhook setup failed" }));
    process.exitCode = 1;
  }
}
