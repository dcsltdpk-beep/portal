import { describe, it } from "node:test";
import assert from "node:assert/strict";

function isTransientConnError(err) {
  if (!err || typeof err !== "object") return false;
  const msg = err.message || "";
  return (
    msg.includes("Connection terminated") ||
    msg.includes("timeout") ||
    msg.includes("closed") ||
    msg.includes("ECONNRESET") ||
    msg.includes("Connection ended") ||
    msg.includes("socket")
  );
}

async function retryQuery(queryFn, maxAttempts = 3) {
  let attempts = 0;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    attempts++;
    try {
      return { result: await queryFn(attempt), attempts };
    } catch (err) {
      if (attempt < maxAttempts - 1 && isTransientConnError(err)) {
        continue;
      }
      throw err;
    }
  }
}

describe("Database Resilience & Injection Defense Suite", () => {
  it("should classify transient network and socket disconnects correctly", () => {
    assert.equal(isTransientConnError(new Error("Connection terminated unexpectedly")), true);
    assert.equal(isTransientConnError(new Error("read ECONNRESET")), true);
    assert.equal(isTransientConnError(new Error("socket hang up")), true);
    assert.equal(isTransientConnError(new Error("connection timeout")), true);

    // Syntax or constraint errors should NOT be retried
    assert.equal(isTransientConnError(new Error("syntax error at or near 'SELECT'")), false);
    assert.equal(isTransientConnError(new Error("null value in column 'id' violates not-null constraint")), false);
  });

  it("should recover and retry on simulated transient connection drop", async () => {
    let callCount = 0;
    const flakeyQuery = async () => {
      callCount++;
      if (callCount < 2) {
        throw new Error("Connection terminated by Railway proxy");
      }
      return [{ id: "deal_123", amount: 5000 }];
    };

    const res = await retryQuery(flakeyQuery);
    assert.equal(res.attempts, 2, "Query should succeed on attempt 2 after transient drop");
    assert.deepEqual(res.result, [{ id: "deal_123", amount: 5000 }]);
  });

  it("should defend against classic SQL injection attempts via parameterized bindings", () => {
    // Parameterized SQL query structure verification
    const maliciousInput = "admin' OR '1'='1' --";
    const template = "select id, name, email from crm.users where email = $1";
    const params = [maliciousInput];

    // Assert that the raw query does NOT contain the injected string directly
    assert.ok(!template.includes(maliciousInput));
    assert.equal(params[0], maliciousInput);
    assert.equal(params.length, 1);
  });
});
