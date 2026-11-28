import { describe, it } from "node:test";
import assert from "node:assert/strict";

const DEFAULT_SCORING_WEIGHTS = {
  asked_price_or_call: 25,
  meeting_booked: 25,
  decision_maker: 20,
  regulated_sector: 15,
  engaged_3plus: 10,
  student_on_services: -20,
};

function calculateLeadScore(lead, weights = DEFAULT_SCORING_WEIGHTS) {
  let score = 0;
  if (lead.asked_price_or_call) score += weights.asked_price_or_call;
  if (lead.meeting_booked) score += weights.meeting_booked;
  if (lead.decision_maker) score += weights.decision_maker;
  if (lead.regulated_sector) score += weights.regulated_sector;
  if (lead.inbound_count >= 3) score += weights.engaged_3plus;
  if (lead.is_student && lead.pipeline === "services") score += weights.student_on_services;
  return Math.max(0, score);
}

function isHotLead(score, threshold = 50) {
  return score >= threshold;
}

describe("AI Lead Qualification & Scoring Engine Suite", () => {
  it("should calculate hot B2B corporate lead score correctly", () => {
    const corporateLead = {
      asked_price_or_call: true, // +25
      meeting_booked: false,
      decision_maker: true,       // +20
      regulated_sector: true,     // +15 (e.g. Banking / Fintech)
      inbound_count: 3,           // +10
      is_student: false,
      pipeline: "services",
    };

    const score = calculateLeadScore(corporateLead);
    assert.equal(score, 70); // 25 + 20 + 15 + 10 = 70
    assert.equal(isHotLead(score, 50), true);
  });

  it("should trigger hot alert when meeting is booked", () => {
    const meetingLead = {
      asked_price_or_call: true, // +25
      meeting_booked: true,       // +25
      decision_maker: false,
      regulated_sector: false,
      inbound_count: 1,
      is_student: false,
      pipeline: "services",
    };

    const score = calculateLeadScore(meetingLead);
    assert.equal(score, 50); // 25 + 25 = 50
    assert.equal(isHotLead(score, 50), true);
  });

  it("should apply negative penalty if student enters B2B enterprise pipeline", () => {
    const studentInServices = {
      asked_price_or_call: true, // +25
      meeting_booked: false,
      decision_maker: false,
      regulated_sector: false,
      inbound_count: 1,
      is_student: true,          // -20 penalty
      pipeline: "services",
    };

    const score = calculateLeadScore(studentInServices);
    assert.equal(score, 5); // 25 - 20 = 5
    assert.equal(isHotLead(score, 50), false);
  });

  it("should floor lead score at 0 without negative scores", () => {
    const lowLead = {
      asked_price_or_call: false,
      meeting_booked: false,
      decision_maker: false,
      regulated_sector: false,
      inbound_count: 0,
      is_student: true,
      pipeline: "services",
    };

    const score = calculateLeadScore(lowLead);
    assert.equal(score, 0);
  });
});
