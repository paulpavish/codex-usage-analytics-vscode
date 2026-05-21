import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { readFileSync } from "node:fs";

import { buildTelemetryScanResult, parseSessionSnapshot } from "../telemetry/parser";

function loadFixture(name: string, updatedAt: number) {
  const fixturePath = path.resolve(process.cwd(), "src/test/fixtures", name);
  const content = readFileSync(fixturePath, "utf8");
  return parseSessionSnapshot(content, fixturePath, updatedAt);
}

test("parses a normal codex session snapshot", () => {
  const snapshot = loadFixture("normal-codex.jsonl", 10);
  assert.ok(snapshot);
  assert.equal(snapshot.sessionId, "session-normal");
  assert.equal(snapshot.totalTokenUsage?.totalTokens, 6100);
  assert.equal(snapshot.lastTokenUsage?.outputTokens, 210);
  assert.equal(snapshot.rateLimits?.primary?.windowMinutes, 300);
  assert.equal(snapshot.rateLimits?.secondary?.usedPercent, 24);
  assert.equal(snapshot.rateLimits?.planType, "plus");
});

test("ignores malformed lines and still finds the final token_count payload", () => {
  const snapshot = loadFixture("malformed-lines.jsonl", 20);
  assert.ok(snapshot);
  assert.equal(snapshot.totalTokenUsage?.totalTokens, 900);
  assert.equal(snapshot.lastTokenUsage?.reasoningOutputTokens, 12);
});

test("captures premium snapshots that omit primary and secondary rate windows", () => {
  const snapshot = loadFixture("premium.jsonl", 30);
  assert.ok(snapshot);
  assert.equal(snapshot.rateLimits?.limitId, "premium");
  assert.equal(snapshot.rateLimits?.primary, null);
  assert.equal(snapshot.rateLimits?.secondary, null);
  assert.equal(snapshot.rateLimits?.credits?.hasCredits, false);
  assert.equal(snapshot.rateLimits?.credits?.balance, "0");
});

test("builds the active session, fallback account limits, and lifetime total", () => {
  const active = loadFixture("null-rate-limits.jsonl", 4000);
  const account = loadFixture("normal-codex.jsonl", 3000);
  const credits = loadFixture("credits-codex.jsonl", 2000);

  assert.ok(active);
  assert.ok(account);
  assert.ok(credits);

  const scanResult = buildTelemetryScanResult([active, account, credits], 3, 3);

  assert.equal(scanResult.activeSession?.sessionId, "session-null-rates");
  assert.equal(scanResult.accountSnapshot?.rateLimits.limitId, "codex");
  assert.equal(scanResult.accountSnapshot?.credits?.balance, "261.7633750000");
  assert.equal(scanResult.accountSnapshot?.creditsAreFallback, true);
  assert.equal(
    scanResult.lifetimeTotalTokens,
    (active.totalTokenUsage?.totalTokens ?? 0) +
      (account.totalTokenUsage?.totalTokens ?? 0) +
      (credits.totalTokenUsage?.totalTokens ?? 0)
  );
});

test("returns null when no token_count payload exists", () => {
  const fixturePath = path.resolve(process.cwd(), "src/test/fixtures", "empty.jsonl");
  const content = readFileSync(fixturePath, "utf8");
  const snapshot = parseSessionSnapshot(content, fixturePath, 100);
  assert.equal(snapshot, null);
});
