import { describe, it } from "node:test";
import assert from "node:assert/strict";

function normalizeChannel(rawChannel) {
  if (!rawChannel) return "email";
  const c = String(rawChannel).toLowerCase().trim();
  if (c === "gmail" || c === "email") return "email";
  if (c === "whatsapp" || c === "wa") return "whatsapp";
  if (c === "facebook" || c === "messenger" || c === "fb") return "facebook";
  if (c === "instagram" || c === "ig") return "instagram";
  return "email";
}

function getChannelBadge(channel) {
  switch (channel) {
    case "email":
      return { label: "Gmail", color: "text-red-700 bg-red-50" };
    case "whatsapp":
      return { label: "WhatsApp", color: "text-emerald-700 bg-emerald-50" };
    case "facebook":
      return { label: "Facebook", color: "text-blue-700 bg-blue-50" };
    case "instagram":
      return { label: "Instagram", color: "text-pink-700 bg-pink-50" };
    default:
      return { label: "Portal", color: "text-slate-700 bg-slate-50" };
  }
}

function deduplicateMessages(messages) {
  const seenMids = new Set();
  return messages.filter((m) => {
    if (!m.mid) return true;
    if (seenMids.has(m.mid)) return false;
    seenMids.add(m.mid);
    return true;
  });
}

describe("Omnichannel Routing & Message Parsing Suite", () => {
  it("should normalize diverse channel aliases correctly", () => {
    assert.equal(normalizeChannel("gmail"), "email");
    assert.equal(normalizeChannel("EMAIL"), "email");
    assert.equal(normalizeChannel("whatsapp"), "whatsapp");
    assert.equal(normalizeChannel("WA"), "whatsapp");
    assert.equal(normalizeChannel("messenger"), "facebook");
    assert.equal(normalizeChannel("FB"), "facebook");
    assert.equal(normalizeChannel("instagram"), "instagram");
    assert.equal(normalizeChannel("ig"), "instagram");
    assert.equal(normalizeChannel("unknown"), "email");
  });

  it("should provide consistent color-coded channel branding", () => {
    const wa = getChannelBadge("whatsapp");
    assert.equal(wa.label, "WhatsApp");
    assert.match(wa.color, /emerald/);

    const fb = getChannelBadge("facebook");
    assert.equal(fb.label, "Facebook");
    assert.match(fb.color, /blue/);

    const ig = getChannelBadge("instagram");
    assert.equal(ig.label, "Instagram");
    assert.match(ig.color, /pink/);

    const gm = getChannelBadge("email");
    assert.equal(gm.label, "Gmail");
    assert.match(gm.color, /red/);
  });

  it("should enforce MID idempotency to eliminate Meta message duplicates", () => {
    const inboundBatch = [
      { id: 1, mid: "m_mid_001", content: "Hi, need pen-testing for our bank" },
      { id: 2, mid: "m_mid_001", content: "Hi, need pen-testing for our bank" }, // Duplicate webhook retry
      { id: 3, mid: "m_mid_002", content: "Also need SOC 2 compliance" },
      { id: 4, mid: null, content: "Direct portal note" },
    ];

    const deduplicated = deduplicateMessages(inboundBatch);
    assert.equal(deduplicated.length, 3);
    assert.deepEqual(
      deduplicated.map((m) => m.id),
      [1, 3, 4]
    );
  });
});
