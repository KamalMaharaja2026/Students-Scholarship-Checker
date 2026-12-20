import type { ZodType, ZodTypeDef } from "zod";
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

/**
 * Ask the LLM for structured JSON. Tries Groq first; if it errors, times out
 * or returns invalid output, retries the same step on NVIDIA.
 */
export async function llmJson<T>(system: string, user: string, schema: ZodType<T, ZodTypeDef, unknown>): Promise<T> {
  for (const p of providers()) {
    if (!p.key) continue;
    try {
      const res = await fetch(p.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${p.key}` },
        body: JSON.stringify({
          model: p.model,
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        }),
        signal: AbortSignal.timeout(25000),
      });
      if (!res.ok) throw new Error(`${p.name} returned ${res.status}`);
      const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const content = data.choices?.[0]?.message?.content ?? "";
      return schema.parse(extractJson(content));
    } catch (e) {
      console.error(`LLM step failed on ${p.name}:`, (e as Error).message);
    }
  }
  throw new LlmUnavailableError("Both LLM providers failed");
}
