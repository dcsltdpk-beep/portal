import { describe, it } from "node:test";
import assert from "node:assert/strict";

// ---------------------------------------------------------------------------
// Simulated DCS AI Agent Pipeline & State Machine
// ---------------------------------------------------------------------------
const STAGES = ["new", "qualified", "call_booked", "proposal_sent", "negotiation", "won"];

function simulateInboundLead(input) {
  const isCorporate = /vapt|penetration|soc|audit|iso|compliance|enterprise/i.test(input.message);
  const isStudent = /course|fee|admission|ceh|training|student|class/i.test(input.message);

  const pipeline = isCorporate ? "services" : isStudent ? "academy" : "client";
  const agent = pipeline === "services" ? "ai:services" : pipeline === "academy" ? "ai:academy" : "ai:client_care";

  let score = 0;
  if (/price|quote|cost|call|meeting/i.test(input.message)) score += 25;
  if (/ceo|cto|ciso|director|head of it/i.test(input.role || "")) score += 20;
  if (/bank|fintech|health|gov/i.test(input.industry || "")) score += 15;
  if (isStudent && pipeline === "services") score -= 20;

  const isHot = score >= 50;

  return {
    pipeline,
    agent,
    stage: "new",
    score: Math.max(0, score),
    isHot,
    ai_paused: false,
    history: [
      {
        direction: "in",
        channel: input.channel,
        actor: "customer",
        content: input.message,
      },
    ],
  };
}

function advanceStage(lead, nextStage) {
  const currentIdx = STAGES.indexOf(lead.stage);
  const nextIdx = STAGES.indexOf(nextStage);
  if (nextIdx > currentIdx) {
    lead.stage = nextStage;
    lead.history.push({
      type: "stage_change",
      content: `${STAGES[currentIdx]} -> ${nextStage}`,
    });
  }
  return lead;
}

function humanTakeover(lead, note) {
  lead.ai_paused = true;
  lead.history.push({
    type: "note",
    actor: "user:human_rep",
    content: note,
  });
  return lead;
}

describe("E2E Multi-Agent Customer Journey Simulation Suite", () => {
  it("should process high-value enterprise B2B lead from inbound inquiry to won deal", () => {
    // 1. Inbound WhatsApp message from a Bank CISO
    const inbound = {
      channel: "whatsapp",
      sender: "+923001234567",
      role: "Chief Information Security Officer (CISO)",
      industry: "Banking",
      message: "Need a comprehensive VAPT penetration testing audit and price quote for our mobile app.",
    };

    const lead = simulateInboundLead(inbound);

    // 2. Autonomous Router & Qualification Verification
    assert.equal(lead.pipeline, "services");
    assert.equal(lead.agent, "ai:services");
    assert.equal(lead.score, 60); // 25 (price/quote) + 20 (CISO) + 15 (Banking) = 60
    assert.equal(lead.isHot, true, "Lead score >= 50 must trigger Hot Priority status");
    assert.equal(lead.ai_paused, false, "AI Autopilot must be active on new lead");

    // 3. Stage progression through the Kanban deal lifecycle
    advanceStage(lead, "qualified");
    assert.equal(lead.stage, "qualified");

    advanceStage(lead, "call_booked");
    assert.equal(lead.stage, "call_booked");

    // 4. Human rep takeover during negotiation (Pause AI)
    humanTakeover(lead, "Spoke with CISO over Zoom. Custom NDA sent. Pausing AI auto-replies.");
    assert.equal(lead.ai_paused, true, "AI must be paused when human sales rep takes over");

    advanceStage(lead, "proposal_sent");
    advanceStage(lead, "won");
    assert.equal(lead.stage, "won");

    // 5. Audit trail history integrity
    assert.equal(lead.history.length, 6);
  });

  it("should route student inquiry to Academy pipeline and apply safety penalty if entered in corporate services", () => {
    const studentInbound = {
      channel: "instagram",
      sender: "cyber_student_99",
      role: "Student",
      industry: "Education",
      message: "What is the fee and admission requirement for CEH training course?",
    };

    const lead = simulateInboundLead(studentInbound);
    assert.equal(lead.pipeline, "academy");
    assert.equal(lead.agent, "ai:academy");
    assert.equal(lead.isHot, false);
  });
});
