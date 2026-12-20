import type { ZodType } from "zod";
import type { Deadline } from "./deadline";
import { LlmUnavailableError } from "./types";

type Provider = { name: string; url: string; key?: string; model: string };

function providers(): Provider[] {
  return [
    {
      name: "groq",
      url: "https://api.groq.com/openai/v1/chat/completions",
      key: process.env.GROQ_API_KEY,
      model: "openai/gpt-oss-120b",
    },
    {
      name: "nvidia",
      url: "https://integrate.api.nvidia.com/v1/chat/completions",
      key: process.env.NVIDIA_API_KEY,
      // Not verified against a live NVIDIA account; override with NVIDIA_MODEL if needed.
      model: process.env.NVIDIA_MODEL || "openai/gpt-oss-120b",
    },
  ];
}

function extractJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(text.slice(start, end + 1));
    throw new Error("no JSON in response");
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function post(p: Provider, system: string, user: string, deadline: Deadline, jsonMode: boolean) {
  return fetch(p.url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${p.key}` },
    body: JSON.stringify({
      model: p.model,
      temperature: 0,
      ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    signal: deadline.signal(20_000),
  });
}

async function callProvider(p: Provider, system: string, user: string, deadline: Deadline): Promise<string> {
  let jsonMode = true;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await post(p, system, user, deadline, jsonMode);
    if (res.ok) {
      const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      return data.choices?.[0]?.message?.content ?? "";
    }
    // Some models reject response_format: retry the same call without it.
    if ((res.status === 400 || res.status === 422) && jsonMode) {
      jsonMode = false;
      continue;
    }
    // Rate limit or server error: one short backoff, bounded by the deadline.
    if ((res.status === 429 || res.status >= 500) && attempt < 2) {
      const retryAfter = Number(res.headers.get("retry-after")) * 1000;
      const wait = Math.min(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 1000 * (attempt + 1), 3000);
      if (deadline.remaining() <= wait + 1000) throw new Error(`${p.name} returned ${res.status}, no time to retry`);
      await sleep(wait);
      continue;
    }
    throw new Error(`${p.name} returned ${res.status}`);
  }
  throw new Error(`${p.name} kept failing`);
}

/**
 * Ask the LLM for structured JSON. Tries Groq first; if it errors, times out
 * or returns invalid output, retries the same step on NVIDIA.
 */
export async function llmJson<T>(system: string, user: string, schema: ZodType<T>, deadline: Deadline): Promise<T> {
  for (const p of providers()) {
    if (!p.key || deadline.expired()) continue;
    try {
      const content = await callProvider(p, system, user, deadline);
      return schema.parse(extractJson(content));
    } catch (e) {
      console.error(`LLM step failed on ${p.name}:`, (e as Error).message);
    }
  }
  throw new LlmUnavailableError("Both LLM providers failed");
}
