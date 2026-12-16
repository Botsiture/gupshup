export async function GET() {
  return Response.redirect(
    "https://github.com/Botsiture/gupshup/archive/refs/heads/main.zip",
    302,
  );
}
