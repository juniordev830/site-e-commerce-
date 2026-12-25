import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import { errorHandler } from "../src/middleware/errors.js";

test("JSON malformed and oversized responses are bounded client errors", async () => {
  const app = express();
  app.use(express.json({ limit: "100kb" }));
  let reached = 0;
  app.post("/body", (_req, res) => { reached++; res.status(204).end(); });
  app.use(errorHandler);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  const send = (body: string) => fetch("http://127.0.0.1:" + address.port + "/body", {
    method: "POST", headers: {"Content-Type": "application/json"}, body
  });
  try {
    const invalid = await send("{");
    assert.equal(invalid.status, 400);
    assert.deepEqual(await invalid.json(), { error: "JSON inválido" });
    const large = await send(JSON.stringify({ value: "x".repeat(110_000) }));
    assert.equal(large.status, 413);
    assert.deepEqual(await large.json(), { error: "Corpo da requisição excede o limite permitido" });
    assert.equal(reached, 0);
    assert.equal((await send("{}")).status, 204);
    assert.equal(reached, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
