import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { SignJWT, jwtVerify } from "jose";

const TEST_SECRET = new TextEncoder().encode("dcs-test-secret-key-32-chars-long!");

async function signSession(session, secret = TEST_SECRET, exp = "7d") {
  return new SignJWT(session)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(secret);
}

async function verifySession(token, secret = TEST_SECRET) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret);
    return payload;
  } catch {
    return null;
  }
}

function leadScope(session, alias = "l", paramIndex = 1) {
  if (session.role === "sales") {
    return {
      sql: `(${alias}.owner_id = $${paramIndex} or ${alias}.owner_id is null)`,
      params: [session.uid],
    };
  }
  return { sql: "true", params: [] };
}

function canManageSettings(session) {
  return session.role === "founder" || session.role === "ai_specialist";
}

describe("Authentication & RBAC Security Suite", () => {
  const founderUser = {
    uid: "11111111-1111-1111-1111-111111111111",
    name: "Founder Admin",
    email: "founder@dcsltd.pk",
    role: "founder",
  };

  const salesUser = {
    uid: "22222222-2222-2222-2222-222222222222",
    name: "Sales Agent",
    email: "sales@dcsltd.pk",
    role: "sales",
  };

  it("should create and verify valid JWT session token", async () => {
    const token = await signSession(founderUser);
    assert.ok(typeof token === "string" && token.length > 20);

    const decoded = await verifySession(token);
    assert.ok(decoded);
    assert.equal(decoded.uid, founderUser.uid);
    assert.equal(decoded.email, founderUser.email);
    assert.equal(decoded.role, "founder");
  });

  it("should reject corrupted or tampered session tokens", async () => {
    const token = await signSession(founderUser);
    const tampered = token.slice(0, -6) + "XXXXXX";
    const result = await verifySession(tampered);
    assert.equal(result, null);
  });

  it("should reject tokens signed with an unauthorized secret", async () => {
    const invalidSecret = new TextEncoder().encode("wrong-secret-key-that-should-fail!");
    const token = await signSession(founderUser, invalidSecret);
    const result = await verifySession(token, TEST_SECRET);
    assert.equal(result, null);
  });

  it("should enforce strict role permissions for CRM settings", () => {
    assert.equal(canManageSettings(founderUser), true);
    assert.equal(canManageSettings({ ...founderUser, role: "ai_specialist" }), true);
    assert.equal(canManageSettings(salesUser), false);
    assert.equal(canManageSettings({ ...founderUser, role: "content" }), false);
    assert.equal(canManageSettings({ ...founderUser, role: "developer" }), false);
  });

  it("should enforce leadScope data isolation for sales roles", () => {
    const salesScope = leadScope(salesUser, "l", 1);
    assert.equal(salesScope.sql, "(l.owner_id = $1 or l.owner_id is null)");
    assert.deepEqual(salesScope.params, [salesUser.uid]);

    const founderScope = leadScope(founderUser, "l", 1);
    assert.equal(founderScope.sql, "true");
    assert.deepEqual(founderScope.params, []);
  });
});
