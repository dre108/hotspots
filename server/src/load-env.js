import { existsSync } from "node:fs";

// Loaded with `node --import` by the dev script, so .env is in process.env
// before any server module runs (db.js reads DATABASE_URL as it's imported).
//
// Why not `node --env-file=.env`? Watch mode then watches the whole folder
// holding .env (server/, node_modules included). On Windows, the first read of
// a file updates its last-access time and the watcher reports that as a change,
// so lazily loaded packages restarted the server mid-request. The dev script
// watches only src/ and .env instead (--watch-path works on Windows and macOS,
// not Linux). The same effect can still restart it once while it starts up,
// when src/ files haven't been read for a while; every src/ module is loaded at
// startup, so that never happens mid-request.
if (!existsSync(".env")) {
    console.error("Missing server/.env: copy .env.example to .env and fill it in.");
    process.exit(1);
}
process.loadEnvFile();
