import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { stateDirectory } from "../core/storage";

const configSchema = z.object({
  chat_id: z.int().refine((id) => id !== 0),
  user_id: z.int().positive(),
  chat_type: z.string().min(1),
});
const successfulResponse = z.object({
  ok: z.literal(true),
  result: z.object({ message_id: z.int().positive() }),
});

export function readTelegramConfig(): z.infer<typeof configSchema> {
  try {
    return configSchema.parse(JSON.parse(readFileSync(join(stateDirectory(), "telegram.json"), "utf8")));
  } catch {
    throw new Error("Missing or invalid telegram.json in the state directory");
  }
}

export const TELEGRAM_TEXT_LIMIT = 4096;

export type SendMessage = (text: string, opts?: { replyTo?: number }) => Promise<{ messageId: number }>;

export function createTelegramClient(
  request: (url: string, options: RequestInit) => Promise<Response>,
  readToken: () => string | undefined = () => process.env.TELEGRAM_BOT_TOKEN,
): SendMessage {
  return async (text, opts) => {
    if (!text.trim() || text.length > TELEGRAM_TEXT_LIMIT) {
      throw new Error("Telegram message must contain 1–4096 characters");
    }
    const { chat_id } = readTelegramConfig();
    const token = readToken();
    if (!token || !/^\d+:[\w-]+$/.test(token)) throw new Error("Missing or invalid TELEGRAM_BOT_TOKEN");

    try {
      const response = await request(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chat_id, text,
          reply_parameters: opts?.replyTo === undefined ? undefined : { message_id: opts.replyTo },
        }),
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error();
      const body = successfulResponse.parse(await response.json());
      return { messageId: body.result.message_id };
    } catch {
      // Telegram and transport errors can echo the request URL or message body.
      throw new Error("Telegram sendMessage failed");
    }
  };
}

export const sendMessage = createTelegramClient((url, options) => fetch(url, options));
