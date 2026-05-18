const REQUEST_TIMEOUT = 30000;

function fetchWithTimeout(url: string, init: RequestInit, timeout = REQUEST_TIMEOUT) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  // 合并外部 signal
  const externalSignal = init.signal;
  if (externalSignal) {
    externalSignal.addEventListener('abort', () => controller.abort());
  }
  return fetch(url, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
}

export function detectProvider(baseUrl: string): "minimax" | "anthropic" | "openai" {
  if (!baseUrl) return "openai";
  if (baseUrl.includes("api.minimax.chat")) return "minimax";
  if (baseUrl.includes("anthropic")) return "anthropic";
  return "openai";
}

function parseJsonFromText(text: string): any {
  // 1. 切掉 </think> 之前的所有内容
  let cleaned = text.replace(/[\s\S]*?<\/think>/gi, "").trim();
  // 2. 找最后一个 } 作为 JSON 结尾，往前找第一个 {
  const lastBrace = cleaned.lastIndexOf('}');
  if (lastBrace !== -1) {
    const before = cleaned.slice(0, lastBrace + 1);
    const firstBrace = before.indexOf('{');
    if (firstBrace !== -1) {
      try { return JSON.parse(before.slice(firstBrace)); } catch {}
    }
  }
  // 3. 兜底：正则提取
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (match) { try { return JSON.parse(match[0]); } catch {} }
  // 4. 去掉 markdown 代码块再试
  cleaned = text.replace(/```json\s*/gi, "").replace(/```\s*/g, "").trim();
  try { return JSON.parse(cleaned); } catch {}
  throw new Error("Failed to parse JSON: " + text.slice(0, 200));
}

async function minimaxChat(params: {
  apiKey: string; baseUrl: string; model: string;
  messages: { role: string; content: string }[]; temperature?: number;
  signal?: AbortSignal;
}) {
  const { apiKey, baseUrl, model, messages, temperature = 0.7, signal } = params;
  const url = `${baseUrl.replace(/\/$/, "")}/text/chatcompletion_v2`;
  const res = await fetchWithTimeout(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, messages, temperature, tokens_to_generate: 1024 }),
    signal,
  });
  if (!res.ok) {
    const errText = await res.text();
    console.error(`[API] ${res.status}`);
    throw new Error(`${res.status}: 请求失败，请检查配置`);
  }
  const data = (await res.json()) as any;
  if (data.base_resp?.status_code && data.base_resp.status_code !== 0) {
    throw new Error(data.base_resp.status_msg);
  }
  const rawText = data.choices?.[0]?.message?.content || data.reply || "";
  return parseJsonFromText(rawText);
}

async function anthropicChat(params: {
  apiKey: string; baseUrl: string; model: string;
  messages: { role: string; content: string }[]; temperature?: number;
  signal?: AbortSignal;
}) {
  const { apiKey, baseUrl, model, messages, temperature = 0.7, signal } = params;
  const url = `${baseUrl.replace(/\/$/, "")}/v1/messages`;
  const res = await fetchWithTimeout(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: 4096, messages, temperature }),
    signal,
  });
  if (!res.ok) {
    const errText = await res.text();
    console.error(`[API] ${res.status}`);
    throw new Error(`${res.status}: 请求失败，请检查配置`);
  }
  const data = (await res.json()) as any;
  if (data.error) throw new Error(data.error.message || "API error");
  const textBlock = Array.isArray(data.content) ? data.content.find((b: any) => b.type === "text") : null;
  return parseJsonFromText(textBlock?.text || "");
}

async function openaiChat(params: {
  apiKey: string; baseUrl: string; model: string;
  messages: { role: string; content: string }[]; temperature?: number;
  signal?: AbortSignal;
}) {
  const { apiKey, baseUrl, model, messages, temperature = 0.7, signal } = params;
  const url = `${baseUrl.replace(/\/$/, "")}/chat/completions`;
  const res = await fetchWithTimeout(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, messages, temperature, max_tokens: 1024 }),
    signal,
  });
  if (!res.ok) {
    const errText = await res.text();
    console.error(`[API] ${res.status}`);
    throw new Error(`${res.status}: 请求失败，请检查配置`);
  }
  const data = (await res.json()) as any;
  if (data.error) throw new Error(data.error.message || "API error");
  return parseJsonFromText(data.choices?.[0]?.message?.content || "");
}

export async function callLLM(params: {
  apiKey: string; baseUrl: string; model: string; provider: string;
  messages: { role: string; content: string }[]; temperature?: number;
  signal?: AbortSignal;
}) {
  const { provider, signal, ...rest } = params;
  const init: any = { ...rest };
  if (signal) init.signal = signal;
  if (provider === "minimax") return minimaxChat({ ...rest, signal } as any);
  if (provider === "anthropic") return anthropicChat({ ...rest, signal } as any);
  return openaiChat({ ...rest, signal } as any);
}
