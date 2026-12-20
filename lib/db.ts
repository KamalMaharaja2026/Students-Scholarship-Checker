import { MongoClient } from "mongodb";
import type { Student } from "./types";

let clientPromise: Promise<MongoClient> | undefined;

// Read-only: this module only ever calls findOne.
export async function findStudent(admissionNo: string): Promise<Student | null> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");
  clientPromise ??= new MongoClient(uri, { serverSelectionTimeoutMS: 8000 }).connect();
  const client = await clientPromise;
  const ids: (string | number)[] = [admissionNo];
  if (/^\d+$/.test(admissionNo)) ids.push(Number(admissionNo));
  const doc = await client
    .db("scholarscout")
    .collection("students")
    .findOne({ admission_no: { $in: ids } }, { projection: { _id: 0 } });
  return (doc as Student | null) ?? null;
}
