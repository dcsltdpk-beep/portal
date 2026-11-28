import { describe, it } from "node:test";
import assert from "node:assert/strict";

function handleMetaWebhookVerify(queryParams, configuredToken = "dcs_meta_2026_secure") {
  const mode = queryParams["hub.mode"];
  const token = queryParams["hub.verify_token"];
  const challenge = queryParams["hub.challenge"];

  if (mode === "subscribe" && token === configuredToken) {
    return { status: 200, challenge };
  }
  return { status: 403, error: "Forbidden verification token" };
}

function validateHeaderAuth(headers, expectedKey = "test-secret-key") {
  const provided = headers["x-dcs-key"] || headers["X-DCS-Key"];
  if (!provided || provided !== expectedKey) {
    return { ok: false, status: 401, error: "Unauthorized Header Auth" };
  }
  return { ok: true, status: 200 };
}

describe("Meta & n8n Webhook Protocol Suite", () => {
  it("should verify Meta Webhook handshake with valid verify_token", () => {
    const query = {
      "hub.mode": "subscribe",
      "hub.verify_token": "dcs_meta_2026_secure",
      "hub.challenge": "1158201444",
    };

    const result = handleMetaWebhookVerify(query);
    assert.equal(result.status, 200);
    assert.equal(result.challenge, "1158201444");
  });

  it("should reject Meta Webhook handshake with mismatched verify_token", () => {
    const query = {
      "hub.mode": "subscribe",
      "hub.verify_token": "invalid_hacker_token",
      "hub.challenge": "1158201444",
    };

    const result = handleMetaWebhookVerify(query);
    assert.equal(result.status, 403);
    assert.match(result.error, /Forbidden/);
  });

  it("should validate X-DCS-Key header for internal n8n portal triggers", () => {
    const valid = validateHeaderAuth({ "x-dcs-key": "test-secret-key" }, "test-secret-key");
    assert.equal(valid.ok, true);
    assert.equal(valid.status, 200);

    const invalid = validateHeaderAuth({ "x-dcs-key": "bad-key" }, "test-secret-key");
    assert.equal(invalid.ok, false);
    assert.equal(invalid.status, 401);

    const missing = validateHeaderAuth({}, "test-secret-key");
    assert.equal(missing.ok, false);
    assert.equal(missing.status, 401);
  });
});
