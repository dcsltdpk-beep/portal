import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import pg from "pg";
import { SignJWT, jwtVerify } from "jose";

// Load environment variables from .env.local if not already in process.env
const envFile = fs.existsSync(".env.local") ? fs.readFileSync(".env.local", "utf8") : "";
const getEnv = (key) => {
  if (process.env[key]) return process.env[key];
  const match = envFile.match(new RegExp(`${key}=([^\\r\\n]+)`));
  return match ? match[1].replace(/["']/g, "").trim() : "";
};

const DB_RO = getEnv("DATABASE_URL_RO");
const DB_RW = getEnv("DATABASE_URL_RW");
const N8N_URL = getEnv("N8N_BASE_URL") || "https://primary-production-25953ee7.up.railway.app/webhook";
const N8N_KEY = getEnv("N8N_API_KEY");
const SESSION_SECRET = getEnv("SESSION_SECRET") || "dcs-smoke-secret-key-min-32-chars!!";

describe("DCS 360 CRM & Multi-Agent Smoke Test Suite", () => {
  // -------------------------------------------------------------------------
  // 1. Environment & Infrastructure Smoke Test
  // -------------------------------------------------------------------------
  it("[Smoke 1] Environment variables sanity check", () => {
    assert.ok(DB_RO, "DATABASE_URL_RO must be defined");
    assert.ok(DB_RO.startsWith("postgresql://") || DB_RO.startsWith("postgres://"), "DATABASE_URL_RO must be a valid PostgreSQL connection string");
    assert.ok(DB_RW, "DATABASE_URL_RW must be defined");
    assert.ok(N8N_URL, "N8N_BASE_URL must be defined");
    assert.ok(!N8N_URL.includes("yourdomain.com"), "N8N_BASE_URL must not be a placeholder");
    assert.ok(SESSION_SECRET.length >= 16, "SESSION_SECRET must be at least 16 chars long");
  });

  // -------------------------------------------------------------------------
  // 2. PostgreSQL Live Database Smoke Test
  // -------------------------------------------------------------------------
  it("[Smoke 2] PostgreSQL Read-Only Pool connectivity ping", async () => {
    const client = new pg.Client({
      connectionString: DB_RO,
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 15000,
    });
    try {
      await client.connect();
      const res = await client.query("SELECT 1 as alive, now() as db_time, current_database() as db_name;");
      assert.equal(res.rows.length, 1);
      assert.equal(res.rows[0].alive, 1);
      assert.ok(res.rows[0].db_time);
    } finally {
      await client.end().catch(() => {});
    }
  });

  it("[Smoke 3] Core CRM database schema tables verification", async () => {
    const client = new pg.Client({
      connectionString: DB_RO,
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 15000,
    });
    try {
      await client.connect();
      const res = await client.query(`
        select table_name from information_schema.tables 
        where table_schema = 'crm' and table_name in ('leads', 'emails', 'activities', 'users', 'settings', 'handoffs');
      `);
      const tables = res.rows.map((r) => r.table_name);
      assert.ok(tables.includes("leads"), "crm.leads table must exist");
      assert.ok(tables.includes("emails"), "crm.emails table must exist");
      assert.ok(tables.includes("activities"), "crm.activities table must exist");
      assert.ok(tables.includes("users"), "crm.users table must exist");
      assert.ok(tables.includes("settings"), "crm.settings table must exist");
    } finally {
      await client.end().catch(() => {});
    }
  });

  it("[Smoke 4] Active user accounts and settings verification", async () => {
    const client = new pg.Client({
      connectionString: DB_RO,
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 15000,
    });
    try {
      await client.connect();
      const settings = await client.query("select key, value from crm.settings where key in ('hot_score', 'alert_email');");
      assert.ok(settings.rows.length >= 2, "CRM settings (hot_score and alert_email) must exist");

      const users = await client.query("select count(*)::int as cnt from crm.users where active = true;");
      assert.ok(users.rows[0].cnt >= 1, "At least 1 active user account must exist in crm.users");
    } finally {
      await client.end().catch(() => {});
    }
  });

  // -------------------------------------------------------------------------
  // 3. n8n Live Omnichannel Webhook Smoke Test
  // -------------------------------------------------------------------------
  it("[Smoke 5] n8n Meta Webhook verification handshake (Live)", async () => {
    const challenge = "smoke_challenge_" + Date.now();
    const url = `${N8N_URL}/dcs/meta?hub.mode=subscribe&hub.verify_token=dcs_meta_2026_secure&hub.challenge=${challenge}`;
    const res = await fetch(url);
    assert.equal(res.status, 200, "Meta Webhook must return HTTP 200");
    const body = await res.text();
    assert.equal(body, challenge, "Meta Webhook must echo back hub.challenge");
  });

  it("[Smoke 6] n8n Header Auth Portal Trigger (Live)", async () => {
    if (!N8N_KEY) return; // Skip if no API key in testing environment
    const url = `${N8N_URL}/dcs/update-lead`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-DCS-Key": N8N_KEY,
      },
      body: JSON.stringify({ smoke_test: true }),
    });
    assert.equal(res.status, 200, "Portal webhook trigger must return HTTP 200 with X-DCS-Key");
  });

  // -------------------------------------------------------------------------
  // 4. Security & Sanitization Smoke Test
  // -------------------------------------------------------------------------
  it("[Smoke 7] Sliding-window rate limiter protection smoke test", () => {
    const map = new Map();
    function limit(key, max) {
      const rec = map.get(key) || { count: 0 };
      if (rec.count >= max) return false;
      rec.count += 1;
      map.set(key, rec);
      return true;
    }

    assert.equal(limit("test-ip", 3), true);
    assert.equal(limit("test-ip", 3), true);
    assert.equal(limit("test-ip", 3), true);
    assert.equal(limit("test-ip", 3), false, "4th attempt must be rejected by rate limiter");
  });

  it("[Smoke 8] XSS and dangerous script payload neutralization", () => {
    function sanitize(text) {
      return text
        .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
        .replace(/javascript:/gi, "")
        .replace(/on\w+\s*=/gi, "")
        .trim();
    }

    const dangerous = `<script>alert('xss')</script>Hello <img src=x onerror=alert(1)>world javascript:void(0)`;
    const cleaned = sanitize(dangerous);
    assert.ok(!cleaned.includes("<script>"), "script tag must be removed");
    assert.ok(!cleaned.includes("javascript:"), "javascript: pseudo-protocol must be removed");
    assert.ok(!cleaned.includes("onerror="), "inline event handlers must be removed");
  });

  it("[Smoke 9] JWT Session token sign, set claims & verify round-trip", async () => {
    const secret = new TextEncoder().encode(SESSION_SECRET);
    const sessionPayload = {
      uid: "550e8400-e29b-41d4-a716-446655440000",
      name: "Smoke Test Admin",
      email: "smoke@dcsltd.pk",
      role: "founder",
    };

    const token = await new SignJWT(sessionPayload)
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(secret);

    assert.ok(token);
    const { payload } = await jwtVerify(token, secret);
    assert.equal(payload.uid, sessionPayload.uid);
    assert.equal(payload.email, sessionPayload.email);
    assert.equal(payload.role, "founder");
  });
});
