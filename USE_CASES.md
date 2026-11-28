# DCS 360 CRM & Multi-Agent Portal — Business Use Cases & Operational Playbooks

> **Dream Cyber Security (DCS)**  
> Omnichannel AI Multi-Agent Customer Relationship Management System  
> Architecture: Next.js 16 (App Router) + PostgreSQL (Railway) + n8n Multi-Agent Orchestration + OpenRouter AI

---

## 🎯 Architectural Overview

The DCS 360 CRM routes inbound communications across **4 live omnichannel gateways** (Gmail, WhatsApp Cloud API, Facebook Messenger, and Instagram DMs) into a unified PostgreSQL database (`crm` schema). Three specialized autonomous AI agents handle inquiries in real-time under tight SLAs:

```
[ Gmail OAuth2 ] ──┐
[ WhatsApp Cloud] ──┼──> [ n8n Workflow Engine ] ──> [ AI Agent Fleet ] ──> [ PostgreSQL crm ]
[ Facebook Graph] ──┤         (Railway)               ├─ Services B2B              ▲
[ Instagram DMs ] ──┘                                 ├─ Academy Admissions        │
                                                      └─ Client Care Support       │
                                                                                   │
[ DCS Sales / Founder Team ] ◄────────────────────────────────────────────────────┘
   ↳ Web Portal: Dashboard | Omnichannel Inbox | Pipelines | Kanban | Settings
```

---

## 📋 Comprehensive Business Use Cases

### 🏢 Use Case 1: Inbound B2B Corporate Cybersecurity Deal (High-Value Pipeline)

* **Persona**: Chief Technology Officer (CTO), Head of IT, or Bank CISO.
* **Channels**: Email (`dcsltd.pk@gmail.com`) or WhatsApp (`+1334630573074509`).
* **Trigger Inbound**:
  > *"We need a comprehensive Penetration Testing (VAPT) and SOC compliance audit for our mobile banking application before our regulatory deadline next month. Can you share quotation details and schedule a technical scoping call?"*
* **AI Multi-Agent Execution Flow**:
  1. **Routing**: n8n Router classifies inquiry intent as `services`.
  2. **Agent Assignment**: Handed off to **Services B2B AI Agent** (`ai:services`).
  3. **Qualification Scoring**:
     * Asked for price / call: `+25 pts`
     * Decision-maker (CTO/CISO): `+20 pts`
     * Regulated sector (Banking/Fintech): `+15 pts`
     * **Total Score: 60 pts (Exceeds Hot Threshold of 50 pts)**.
  4. **Calendar Integration**: Agent queries Google Calendar (`DCS Clients` calendar), finds earliest available scoping slots, and drafts / delivers a calendar invitation link directly.
  5. **Auto-Dispatch**:
     * Delivers immediate AI auto-reply via channel (Gmail OAuth2 / WhatsApp).
     * Raises **Urgent Hot Lead Alert** email to `dcsltd.pk@gmail.com`.
  6. **Portal Sync**: Lead appears in `/dashboard` under **Hot Leads (Call Today)** with flame badge (`🔥 60 pts`) and in `/pipelines/services`.

---

### 🎓 Use Case 2: Academy Admissions & Student Qualification (High Volume)

* **Persona**: Student, University Graduate, or Career Switcher.
* **Channels**: WhatsApp Business, Facebook Messenger, or Instagram DMs.
* **Trigger Inbound**:
  > *"Assalam o Alaikum, mujhe Certified Ethical Hacker (CEH) aur Bug Bounty course ki details aur fee structure chahiye. Kya weekend classes available hain?"*
* **AI Multi-Agent Execution Flow**:
  1. **Routing**: Intent classified as `academy`.
  2. **Agent Assignment**: Handed off to **Academy Admissions AI Agent** (`ai:academy`).
  3. **Qualification & Guardrail**:
     * Marked as `is_student: true`.
     * If the student inadvertently enters the enterprise Services pipeline, negative points modifier (`-20 pts`) is applied to avoid inflating B2B corporate revenue forecasts.
     * Enters Academy pipeline (`/pipelines/academy`) in `enquiry` stage.
  4. **Auto-Reply Content**: Agent provides exact curriculum modules, upcoming batch dates, fee structure, and counselor meeting booking link.
  5. **Typing Simulation**: 2-second realistic delay before dispatch on WhatsApp/Instagram for organic conversational feel.

---

### 🛎️ Use Case 3: 24/7 Client Care & Urgent Incident Triage

* **Persona**: Existing Contracted Client or Enterprise Account Lead.
* **Channels**: Any Omnichannel Gateway (Email / WhatsApp / Social).
* **Trigger Inbound**:
  > *"Urgent: We are detecting an anomalous spike in outbound SSH traffic from our production database server. Need immediate incident response support."*
* **AI Multi-Agent Execution Flow**:
  1. **Routing**: Classified as `client_care`.
  2. **Agent Assignment**: Handed off to **Client Care AI Agent** (`ai:client_care`).
  3. **Immediate Action**:
     * AI acknowledges incident receipt immediately: *"Incident logged under priority P1. Alerting DCS Security Operations Center team right now."*
     * Calls database function `crm.raise_handoff(...)` with priority `Urgent`.
  4. **Instant Escalation**:
     * Alerts sent via email to DCS On-Call Engineer.
     * Appears at the top of `/handoffs` page in the portal with red `[Urgent]` status badge.

---

### 💬 Use Case 4: Real-Time Omnichannel Unified Inbox Operations

* **Persona**: DCS Sales Rep or Founder using the Web Portal (`/inbox`).
* **Operational Flow**:
  1. User navigates to `/inbox`.
  2. **Unified Queue**: Left pane displays all conversations across Gmail, WhatsApp, Facebook, and Instagram sorted chronologically with live color-coded brand badges.
  3. **Instant Filter Switcher**:
     * `Needs human`: Inquiries where AI raised a handoff or customer asked for bespoke human proposal.
     * `AI replied`: Inquiries handled autonomously by the AI fleet.
     * `All channels`: Complete omni-feed.
  4. **Interactive Chat Timeline**:
     * Customer message bubble (Left).
     * AI Agent auto-reply bubble (Right) showing exact agent attribution (`Services B2B`, `Academy Admissions`, `Client Care`).
  5. **Anchored Omnichannel Composer**:
     * Allows sales rep to step in, type a follow-up, and click **"Send via WhatsApp"** or **"Send via Messenger"**.
     * Message is instantly logged to `crm.activities` and customer timeline.

---

### ⏸️ Use Case 5: Human Handoff & Hybrid Co-Pilot Control

* **Persona**: Human Sales Specialist stepping into an active lead discussion.
* **Operational Flow**:
  1. In Lead Profile (`/leads/[id]`), the representative clicks **"Pause AI"**.
  2. Lead attribute `ai_paused` is set to `true`.
  3. The autonomous AI agent stops auto-replying to that specific customer, allowing the human sales engineer to conduct negotiations, sign NDAs, and send bespoke PDF proposals without AI interference.
  4. Once onboarding is concluded, representative clicks **"Resume AI"** to return routine triage back to the multi-agent autopilot.

---

### 📊 Use Case 6: Executive Dashboard & Live SLA Monitoring

* **Persona**: Founder / Managing Director reviewing business performance.
* **Portal Views (`/dashboard`)**:
  * **Inbound Volume Card**: Total leads in 7 days, calls booked, proposals sent, deals won.
  * **Action Today Card**: Immediate count of hot leads requiring a phone call today and open handoffs.
  * **Qualified Rate (Animated Percentage Ring)**: Real-time SVG circular gauge tracking corporate qualification percentage over 30 days.
  * **AI Auto-Pilot SLA**: Total AI auto-replies generated (7 days & lifetime) with instant delivery under 5 minutes.
  * **Leads by Channel**: Visual breakdown showing channel contribution (Gmail vs WhatsApp vs Meta).

---

## 🧪 Automated Testing Suite Matrix

| Test Suite | File Path | Focus Area | Verification Points |
| :--- | :--- | :--- | :--- |
| **Auth & Security** | `tests/auth.test.mjs` | JWT, Cookies & RBAC | Sign/verify token, expired tokens, tampered tokens, role checks, `leadScope` isolation |
| **Lead Scoring** | `tests/scoring.test.mjs` | Multi-Agent Scoring | Signal point calculation, Hot threshold (>=50), student penalty (-20), score flooring |
| **Omnichannel** | `tests/omnichannel.test.mjs` | Channel Routing | Channel normalization, color themes, MID deduplication & idempotency |
| **Webhooks** | `tests/webhooks.test.mjs` | Handshake Protocols | Meta verification token challenge (`hub.challenge`), Header Auth (`X-DCS-Key`) |
| **Validation** | `tests/validation.test.mjs` | Input Sanitization | RFC 4122 UUID validation, Omnichannel message payload validation |

### Running the Test Suite
```bash
npm test
```
