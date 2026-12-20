import { runAgent, userMessage } from "@/lib/agent";
import type { ProgressEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Hobby plan cap; confirm the current limit in the Vercel docs (open question in plan.md).
export const maxDuration = 60;

export async function POST(req: Request) {
  let admissionNo = "";
  try {
    const body = await req.json();
    if (typeof body?.admissionNo === "string") admissionNo = body.admissionNo.trim();
  } catch {}
  // Must be a plain string of safe characters (also blocks Mongo operator objects).
  if (!/^[A-Za-z0-9/_-]{1,32}$/.test(admissionNo)) {
    return new Response(JSON.stringify({ error: "Enter a valid admission number." }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: ProgressEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      try {
        await runAgent(admissionNo, emit);
      } catch (e) {
        emit(userMessage(e));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" },
  });
}
