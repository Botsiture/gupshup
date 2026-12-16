import { db } from "@/db";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

function safeErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw
    .replace(/(postgres(?:ql)?:\/\/[^:]+:)[^@]+@/gi, "$1[redacted]@")
    .replace(/(password\s*[=:]\s*)\S+/gi, "$1[redacted]")
    .slice(0, 240);
}

export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return Response.json({ ok: true });
  } catch (error) {
    const message = safeErrorMessage(error);
    console.error(JSON.stringify({
      event: "pixora_db_health_failed",
      name: error instanceof Error ? error.name : "UnknownError",
      message,
    }));
    return Response.json({
      ok: false,
      error: {
        name: error instanceof Error ? error.name : "UnknownError",
        message,
      },
    }, { status: 500 });
  }
}
