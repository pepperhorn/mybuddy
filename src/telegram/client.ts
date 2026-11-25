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
const successfulEdit = z.object({
  ok: z.literal(true),
  result: z.union([z.literal(true), successfulResponse.shape.result.extend({ text: z.string().optional() })]),
});
const successfulAnswer = z.object({ ok: z.literal(true), result: z.literal(true) });

export function readTelegramConfig(): z.infer<typeof configSchema> {
  try {
    return configSchema.parse(JSON.parse(readFileSync(join(stateDirectory(), "telegram.json"), "utf8")));
  } catch {
    throw new Error("Missing or invalid telegram.json in the state directory");
  }
}

export const TELEGRAM_TEXT_LIMIT = 4096;

export type AlertButton = { text: string; callback_data: "y" | "n" };
export type SendMessage = (text: string, opts?: {
  replyTo?: number;
  keyboard?: AlertButton[][];
}) => Promise<{ messageId: number }>;
export type AnswerCallback = (id: string, text: string) => Promise<void>;
export type RemoveKeyboard = (messageId: number) => Promise<void>;
export type AppendAlertFooter = (messageId: number, footer: string) => Promise<void>;

export function createTelegramApi(
  request: (url: string, options: RequestInit) => Promise<Response>,
  readToken: () => string | undefined = () => process.env.TELEGRAM_BOT_TOKEN,
): {
  sendMessage: SendMessage;
  answerCallback: AnswerCallback;
  removeKeyboard: RemoveKeyboard;
  appendAlertFooter: AppendAlertFooter;
} {
  async function call<T>(method: string, body: object, schema: z.ZodType<T>): Promise<T> {
    const token = readToken();
    if (!token || !/^\d+:[\w-]+$/.test(token)) throw new Error("Missing or invalid TELEGRAM_BOT_TOKEN");
    try {
      const response = await request(`https://api.telegram.org/bot${token}/${method}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error();
      return schema.parse(await response.json());
    } catch {
      // Telegram and transport errors can echo the request URL or message body.
      throw new Error(`Telegram ${method} failed`);
    }
  }

  const sendMessage: SendMessage = async (text, opts) => {
    if (!text.trim() || text.length > TELEGRAM_TEXT_LIMIT) {
      throw new Error("Telegram message must contain 1–4096 characters");
    }
    const { chat_id } = readTelegramConfig();
    const body = await call("sendMessage", {
      chat_id, text,
      reply_parameters: opts?.replyTo === undefined ? undefined : { message_id: opts.replyTo },
      reply_markup: opts?.keyboard === undefined ? undefined : { inline_keyboard: opts.keyboard },
    }, successfulResponse);
    return { messageId: body.result.message_id };
  };
  function clearKeyboard(chat_id: number, message_id: number) {
    return call("editMessageReplyMarkup", {
      chat_id, message_id, reply_markup: { inline_keyboard: [] },
    }, successfulEdit);
  }

  return {
    sendMessage,
    async answerCallback(id, text) {
      await call("answerCallbackQuery", { callback_query_id: id, text }, successfulAnswer);
    },
    async removeKeyboard(messageId) {
      await clearKeyboard(readTelegramConfig().chat_id, messageId);
    },
    async appendAlertFooter(messageId, footer) {
      const { chat_id } = readTelegramConfig();
      // Telegram returns the original text when it removes an ordinary message's keyboard.
      // Reuse it here so the proof code never has to leave the Telegram client.
      const { result } = await clearKeyboard(chat_id, messageId);
      if (result === true || result.message_id !== messageId || !result.text) {
        throw new Error("Telegram did not return the original alert");
      }
      const text = result.text + "\n" + footer;
      if (text.length > TELEGRAM_TEXT_LIMIT) throw new Error("Edited Telegram alert exceeds the text limit");
      await call("editMessageText", {
        chat_id, message_id: messageId, text,
        reply_markup: { inline_keyboard: [] },
      }, successfulEdit);
    },
  };
}

export function createTelegramClient(
  request: Parameters<typeof createTelegramApi>[0],
  readToken?: Parameters<typeof createTelegramApi>[1],
): SendMessage {
  return createTelegramApi(request, readToken).sendMessage;
}

export const { sendMessage, answerCallback, removeKeyboard, appendAlertFooter } =
  createTelegramApi((url, options) => fetch(url, options));
