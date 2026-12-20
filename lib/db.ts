import { MongoClient, type Db } from "mongodb";
import type { Student } from "./types";

let clientPromise: Promise<MongoClient> | undefined;

async function getClient(): Promise<MongoClient> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");
  if (!clientPromise) {
    // A failed connection must not stay cached on a warm instance.
    clientPromise = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 }).connect().catch((e) => {
      clientPromise = undefined;
      throw e;
    });
  }
  return clientPromise;
}

export async function getDb(): Promise<Db> {
  return (await getClient()).db("scholarscout");
}

// The `students` collection is only ever read (findOne). Nothing here writes to it.
export async function findStudent(admissionNo: string): Promise<Student | null> {
  const db = await getDb();
  const ids: (string | number)[] = [admissionNo];
  if (/^\d+$/.test(admissionNo)) ids.push(Number(admissionNo));
  const doc = await db
    .collection("students")
    .findOne({ admission_no: { $in: ids } }, { projection: { _id: 0 } });
  return (doc as Student | null) ?? null;
}
