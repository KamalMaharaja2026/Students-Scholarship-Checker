import { getDb } from "./db";
import { todayIST } from "./dates";

export type LimitResult = "ok" | "cooldown" | "daily_cap";

// Separate collection: never touches `students`.
type Row = { _id: string; last?: number; ok?: boolean; n?: number };
const RUNNING_TIMEOUT_MS = 90_000; // a run that never finished (function killed) may be retried after this

/** The key for a student's cooldown: always the admission number stored in the record, never what was typed. */
export const limitKey = (storedAdmissionNo: unknown) => `adm:${String(storedAdmissionNo).trim().toLowerCase()}`;

const MAX_KEY_FAILURES_PER_HOUR = 10;
const hourBucket = (now: number) => `opfail:${Math.floor(now / 3_600_000)}`;

/** Operator-key guesses are throttled globally: after 10 wrong keys in an hour, the key is not even checked. */
export async function operatorAttemptsAllowed(now = Date.now()): Promise<boolean> {
  const row = await (await rows()).findOne({ _id: hourBucket(now) });
  return (row?.n ?? 0) < MAX_KEY_FAILURES_PER_HOUR;
}

export async function recordOperatorFailure(now = Date.now()) {
  await (await rows()).updateOne({ _id: hourBucket(now) }, { $inc: { n: 1 } }, { upsert: true });
}

export const cooldownMinutes = () => Number(process.env.COOLDOWN_MINUTES) || 10;
const dailyCap = () => Number(process.env.DAILY_RUN_CAP) || 50;

async function rows() {
  return (await getDb()).collection<Row>("rate_limits");
}

/** Per-student cooldown plus a global daily cap. Atomic, so it holds across serverless instances. */
export async function acquireRun(storedAdmissionNo: unknown, now = Date.now()): Promise<LimitResult> {
  const col = await rows();
  const id = limitKey(storedAdmissionNo);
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
    await releaseRun(storedAdmissionNo);
    return "daily_cap";
  }
  return "ok";
}

export async function completeRun(storedAdmissionNo: unknown) {
  await (await rows()).updateOne({ _id: limitKey(storedAdmissionNo) }, { $set: { ok: true } });
}

/** Failed runs don't lock the student out, and give their slot in the daily cap back. */
export async function releaseRun(storedAdmissionNo: unknown, now = Date.now()) {
  try {
    const col = await rows();
    await col.updateOne({ _id: limitKey(storedAdmissionNo) }, { $set: { last: 0, ok: true } });
    await col.updateOne({ _id: `day:${todayIST(new Date(now))}`, n: { $gt: 0 } }, { $inc: { n: -1 } });
  } catch (e) {
    console.error("releaseRun failed:", (e as Error).message);
  }
}
