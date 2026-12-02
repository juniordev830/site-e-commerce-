import { test } from "node:test";
import assert from "node:assert/strict";
import { validateSeedAdminCredentials } from "../prisma/seed-credentials.ts";

test("seed rejects the documented example administrator password", () => {
  assert.throws(
    () => validateSeedAdminCredentials("admin@loja.local", "troque-esta-senha"),
    /senha.*20 caracteres/i,
  );
  assert.throws(
    () => validateSeedAdminCredentials("admin@example.com", "A".repeat(73)),
    /no máximo 72/i,
  );
});

test("seed rejects short or obvious administrator passwords", () => {
  for (const password of ["admin", "password123", "12345678901234567890", "a".repeat(20)]) {
    assert.throws(
      () => validateSeedAdminCredentials("admin@example.com", password),
      /senha.*forte|senha.*20 caracteres/i,
      password,
    );
  }
});

test("seed accepts a long passphrase and normalizes the administrator email", () => {
  assert.deepEqual(
    validateSeedAdminCredentials("  ADMIN@Example.COM  ", "Cavalo-Verde!Chuva-2026#Porta"),
    {
      email: "admin@example.com",
      password: "Cavalo-Verde!Chuva-2026#Porta",
    },
  );
});
