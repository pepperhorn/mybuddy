import { expect, test } from "bun:test";
import { setupWebhook } from "../../scripts/setup";

const url = "https://example.test/hook/fixture-url";
const botToken = "123:fixture-token";
const webhookSecret = "fixture-header";

const allowedUpdates = ["message", "callback_query"];

function fixture(info: unknown = { url, allowed_updates: ["callback_query", "message"] }) {
  const calls: { method: string; body: unknown }[] = [];
  const deps = {
    botToken, webhookSecret,
    request: async (endpoint: string, init: RequestInit) => {
      const method = endpoint.split("/").at(-1)!;
      expect(endpoint.startsWith("https://api.telegram.org/bot")).toBe(true);
      expect(init.redirect).toBe("error");
      const body = JSON.parse(String(init.body));
      calls.push({ method, body });
      return Response.json({ ok: true, result: method === "getWebhookInfo" ? info : true });
    },
    send: async (message: string) => {
      calls.push({ method: "sendMessage", body: message });
      return { messageId: 7 };
    },
  };
  return { deps, calls };
}

test("sets message and callback delivery, reads it back, then sends a test", async () => {
  const { deps, calls } = fixture();
  const out = await setupWebhook([url], deps);
  expect(calls.map((call) => call.method)).toEqual(["setWebhook", "getWebhookInfo", "sendMessage"]);
  expect(calls[0].body).toEqual({ url, allowed_updates: allowedUpdates, secret_token: webhookSecret });
  expect(calls[2].body).toContain("/status");
  expect(out).toEqual({ registered: true, messageId: 7 });
});

test("remove clears the webhook without sending or needing the webhook secret", async () => {
  const { deps, calls } = fixture({ url: "" });
  expect(await setupWebhook(["--remove"], { ...deps, webhookSecret: undefined })).toEqual({ registered: false });
  expect(calls.map((call) => call.method)).toEqual(["deleteWebhook", "getWebhookInfo"]);
});

test.each([
  { url: "https://example.test/other", allowed_updates: allowedUpdates },
  { url, allowed_updates: ["message"] },
  { url, allowed_updates: ["message", "message"] },
  { url, allowed_updates: [...allowedUpdates, "message_reaction"] },
])
("unexpected webhook read-back stops before delivery", async (info) => {
  const { deps, calls } = fixture(info);
  await expect(setupWebhook([url], deps)).rejects.toThrow("Telegram webhook registration could not be verified");
  expect(calls.map((call) => call.method)).toEqual(["setWebhook", "getWebhookInfo"]);
});

test("invalid input and credentials fail before any request", async () => {
  const { deps, calls } = fixture();
  for (const target of [[], ["http://example.test/hook"], ["https://x:y@example.test"], [url, "extra"]]) {
    await expect(setupWebhook(target, deps)).rejects.toThrow();
  }
  await expect(setupWebhook([url], { ...deps, webhookSecret: "invalid secret" })).rejects.toThrow();
  expect(calls).toEqual([]);
});

test("transport and API errors never echo the bot token, webhook URL, or header", async () => {
  const { deps } = fixture();
  for (const request of [
    async () => { throw new Error(`${botToken} ${url} ${webhookSecret}`); },
    async () => Response.json({ ok: false, description: `${botToken} ${url} ${webhookSecret}` }),
  ]) {
    await expect(setupWebhook([url], { ...deps, request })).rejects.toThrow(/^Telegram setWebhook failed$/);
  }
});
