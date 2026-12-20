/* Local embedded Postgres for dev screenshots — not used in deployment. */
import EmbeddedPostgres from "embedded-postgres";

const pg = new EmbeddedPostgres({
  databaseDir: process.env.PGDATA_DIR || "/tmp/pgdata-pixora",
  user: "postgres",
  password: "postgres",
  port: Number(process.env.PGPORT || 5432),
  persistent: true,
  autoRehydrateSymlinks: true,
});

async function main() {
  try {
    await pg.initialise();
  } catch (e) {
    console.log("initialise:", e.message);
  }
  await pg.start();
  try {
    await pg.createDatabase("pixora");
  } catch (e) {
    console.log("createDatabase:", e.message);
  }
  console.log("PG_READY on port", 5432);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
