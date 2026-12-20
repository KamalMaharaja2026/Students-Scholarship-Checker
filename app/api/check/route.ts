import { after } from "next/server";
import { genericDoneMessage, runAgent, userMessage } from "@/lib/agent";
import { isOperator } from "@/lib/auth";
import { operatorAttemptsAllowed, recordOperatorFailure } from "@/lib/limits";
import type { ProgressEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Hobby plan cap; confirm the current limit in the Vercel docs (open question in plan.md).
// lib/agent.ts keeps all work inside a 35s deadline and the email send inside 15s more.
export const maxDuration = 60;

const NDJSON = { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" };

/** True only for a correct operator key. Wrong guesses are counted, and throttled after 10 an hour. */
async function checkOperator(key: unknown): Promise<boolean> {
  if (typeof key !== "string" || key.length === 0) return false;
  try {
    if (!(await operatorAttemptsAllowed())) return false;
    if (isOperator(key)) return true;
    await recordOperatorFailure();
  } catch (e) {
    console.error("operator check failed:", (e as Error).message);
  }
  return false;
}

export async function POST(req: Request) {
  let admissionNo = "";
  let operatorKey: unknown;
  try {
    const body = await req.json();
    if (typeof body?.admissionNo === "string") admissionNo = body.admissionNo.trim();
    operatorKey = body?.operatorKey;
  } catch {}
  // Must be a plain string of safe characters (also blocks Mongo operator objects).
  if (!/^[A-Za-z0-9/_-]{1,32}$/.test(admissionNo)) {
    return new Response(JSON.stringify({ error: "Enter a valid admission number." }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (!(await checkOperator(operatorKey))) {
    // Students get the same instant answer for every admission number (registered, unknown, inside
    // the cooldown, daily cap reached), so neither the text nor the response time reveals which
    // numbers exist. The work runs after the response is sent.
    after(async () => {
      try {
        await runAgent(admissionNo, false, () => {});
      } catch (e) {
        userMessage(e); // logs the error
      }
    });
    const done: ProgressEvent = { type: "done", sent: false, dryRun: false, message: genericDoneMessage() };
    return new Response(JSON.stringify(done) + "\n", { headers: NDJSON });
  }

  // Operators see the live progress and, in dry run, the full email.
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: ProgressEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      try {
        await runAgent(admissionNo, true, emit);
      } catch (e) {
        emit(userMessage(e));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: NDJSON });
}
