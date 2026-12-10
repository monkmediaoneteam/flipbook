import { test } from "node:test";
import assert from "node:assert/strict";
import { SESSION_MAX_AGE, checkCredentials, createSessionToken, isValidSessionToken, missingAuthSettings } from "../src/lib/auth.ts";

const setup = () => Object.assign(process.env, { ADMIN_EMAIL: "admin@example.test", ADMIN_PASSWORD: "unit-test-only", SESSION_SECRET: "unit-test-secret" });

test("needs both the email and the password", async () => {
  setup();
  assert.equal(await checkCredentials(" Admin@Example.test ", "unit-test-only"), true);
  assert.equal(await checkCredentials("other@example.test", "unit-test-only"), false);
  assert.equal(await checkCredentials("admin@example.test", "wrong"), false);
  assert.equal(await checkCredentials(undefined, "unit-test-only"), false);
});

test("sign-in is refused when a setting is missing", async () => {
  setup();
  delete process.env.ADMIN_EMAIL;
  assert.deepEqual(missingAuthSettings(), ["ADMIN_EMAIL"]);
  assert.equal(await checkCredentials("", "unit-test-only"), false);
  assert.equal(await isValidSessionToken("9999999999.abc"), false);
});

test("sessions expire, resist tampering and are revoked by a password change", async () => {
  setup();
  const now = Date.now();
  const token = await createSessionToken(now);
  const [expires, signature] = token.split(".");
  assert.equal(await isValidSessionToken(token, now), true);
  assert.equal(await isValidSessionToken(token, now + (SESSION_MAX_AGE + 1) * 1000), false);
  assert.equal(await isValidSessionToken(`${Number(expires) + 999999}.${signature}`, now), false);
  assert.equal(await isValidSessionToken(`${token}.x`, now), false);
  process.env.ADMIN_PASSWORD = "changed";
  assert.equal(await isValidSessionToken(token, now), false);
});
