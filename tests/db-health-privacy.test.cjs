const { readFileSync } = require("node:fs");
const vm = require("node:vm");
const { join } = require("node:path");
const assert = require("node:assert/strict");
const test = require("node:test");

const source = readFileSync(join(__dirname, "../app/api/health/db/route.ts"), "utf8")
  .replace(/^import[^\n]*\n/gm, "")
  .replace(/^export /gm, "");

function route(query) {
  const logs = [];
  const GET = vm.runInNewContext(source + "\nGET", {
    Response,
    prisma: { $queryRaw: query },
    console: { error: (...args) => logs.push(args.map(String).join(" ")) },
  });
  return { GET, logs };
}

test("DB health returns only the non-cacheable status on success", async () => {
  let queries = 0;
  const { GET, logs } = route(() => ++queries);
  const response = await GET();
  assert.equal(queries, 1);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { ok: true, database: "connected" });
  assert.deepEqual(logs, []);
});

test("DB health never logs or returns raw errors on failure", async () => {
  const { GET, logs } = route(() => { throw new Error("synthetic private detail"); });
  const response = await GET();
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { ok: false, database: "error" });
  assert.deepEqual(logs, ["Database health probe failed"]);
});
