import { getDb } from "./db";
import { todayIST } from "./dates";

export type LimitResult = "ok" | "cooldown" | "daily_cap";

// Separate collection: never touches `students`.
type Row = { _id: string; last?: number; ok?: boolean; n?: number };
const RUNNING_TIMEOUT_MS = 90_000; // a run that never finished (function killed) may be retried after this

export const cooldownMinutes = () => Number(process.env.COOLDOWN_MINUTES) || 10;
const dailyCap = () => Number(process.env.DAILY_RUN_CAP) || 50;

async function rows() {
  return (await getDb()).collection<Row>("rate_limits");
}

/** Per-student cooldown plus a global daily cap. Atomic, so it holds across serverless instances. */
export async function acquireRun(admissionNo: string, now = Date.now()): Promise<LimitResult> {
  const col = await rows();
  const id = `adm:${admissionNo}`;
  const claim = await col.updateOne(
    {
      _id: id,
      $or: [
        { last: { $lte: now - cooldownMinutes() * 60_000 } },
        { ok: false, last: { $lte: now - RUNNING_TIMEOUT_MS } },
      ],
    },
    { $set: { last: now, ok: false } },
  );
  if (claim.matchedCount === 0) {
    try {
      await col.insertOne({ _id: id, last: now, ok: false });
    } catch (e) {
      if ((e as { code?: number }).code === 11000) return "cooldown";
      throw e;
    }
  }
  const day = await col.findOneAndUpdate(
    { _id: `day:${todayIST(new Date(now))}` },
    { $inc: { n: 1 } },
    { upsert: true, returnDocument: "after" },
  );
  if ((day?.n ?? 1) > dailyCap()) {
    await releaseRun(admissionNo);
    return "daily_cap";
  }
  return "ok";
}

export async function completeRun(admissionNo: string) {
  await (await rows()).updateOne({ _id: `adm:${admissionNo}` }, { $set: { ok: true } });
}

/** Failed runs don't lock the student out. */
export async function releaseRun(admissionNo: string) {
  try {
    await (await rows()).updateOne({ _id: `adm:${admissionNo}` }, { $set: { last: 0, ok: true } });
  } catch (e) {
    console.error("releaseRun failed:", (e as Error).message);
  }
}
