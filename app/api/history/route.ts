import { NextResponse } from "next/server";
import { getHistory } from "@/lib/db";

export async function GET() {
  try {
    const records = await getHistory(30);
    return NextResponse.json(records);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
