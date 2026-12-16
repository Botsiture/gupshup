/* Seed the demo content as soon as the server boots (no-op if users already exist). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { ensureSeed } = await import("./server/seed");
    await ensureSeed();
  } catch (e) {
    console.error("[seed] skipped for now, will retry on first request:", (e as Error).message);
  }
}
