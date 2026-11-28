import { describe, it } from "node:test";
import assert from "node:assert/strict";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validateLeadId(leadId) {
  if (!leadId || typeof leadId !== "string") return false;
  return UUID_REGEX.test(leadId.trim());
}

function validateOmniMessage(leadId, content) {
  if (!content || !content.trim()) return { ok: false, error: "Write a message first." };
  if (!validateLeadId(leadId)) return { ok: false, error: "Valid Lead ID is required for omnichannel reply." };
  return { ok: true };
}

describe("Input Validation & Error Resilience Suite", () => {
  it("should validate standard RFC 4122 UUID formats", () => {
    assert.equal(validateLeadId("550e8400-e29b-41d4-a716-446655440000"), true);
    assert.equal(validateLeadId("3A6DCD99-78DF-44EC-83A8-9C2B08402BBF"), true);
    assert.equal(validateLeadId("not-a-valid-uuid"), false);
    assert.equal(validateLeadId(""), false);
    assert.equal(validateLeadId(null), false);
    assert.equal(validateLeadId(undefined), false);
  });

  it("should validate Omnichannel reply inputs strictly", () => {
    const valid = validateOmniMessage("550e8400-e29b-41d4-a716-446655440000", "Hello, here is our quote.");
    assert.equal(valid.ok, true);

    const emptyMsg = validateOmniMessage("550e8400-e29b-41d4-a716-446655440000", "   ");
    assert.equal(emptyMsg.ok, false);
    assert.equal(emptyMsg.error, "Write a message first.");

    const badLead = validateOmniMessage("invalid-id", "Hello");
    assert.equal(badLead.ok, false);
    assert.equal(badLead.error, "Valid Lead ID is required for omnichannel reply.");
  });
});
