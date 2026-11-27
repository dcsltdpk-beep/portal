# DCS 360 CRM & Multi-Agent Portal

The enterprise-grade team portal and automation backbone for **DREAM CYBER SECURITY (PRIVATE) LIMITED** (DCS). 

The portal connects directly to **Railway PostgreSQL** (dedicated `crm` schema) for real-time reads and direct operations, and communicates with the **n8n Automation Engine** via secured webhooks for multi-agent dispatch, Gmail API synchronization, lead timeline logging, and Google Calendar scheduling.

- **Production Portal:** [https://portal-alpha-teal.vercel.app](https://portal-alpha-teal.vercel.app)
- **Tech Stack:** Next.js 16 (App Router, Server Actions, Turbopack) · React 19 · TypeScript · Tailwind CSS 4 · `pg` (Resilient Dual Connection Pools) · `jose` (JWT Session Cookies) · `bcryptjs` · n8n LangChain Multi-Agent Engine

---

## Architecture Overview

```
[Inbound Communication Channels]
   ├─ Gmail (Automated 1m polling) ─────┐
   ├─ WhatsApp Cloud API (Webhook) ─────┼──► [n8n Automation Engine]
   └─ Website Lead Ingestion Forms ─────┘       │
                                                ├─ LangChain Router (Services | Academy | Client Care | Spam)
                                                ├─ 3 Autonomous AI Agents (Gemini via OpenRouter + Memory)
                                                ├─ Google Calendar Integration ("DCS Clients")
                                                ├─ Automated Hot Lead & Handoff Alerts
                                                │
                                                ▼
[Railway PostgreSQL (`crm` schema)] ◄───────────┤ (upsert_lead, log_message, ai_update_lead, after_turn)
   ▲                                            │
   │ Direct Reads (`portal_ro`)                 │
   │ Direct Writes: close handoffs, settings    │
   │                                            │
[Next.js 16 Portal on Vercel] ──────────────────┘
   └─ Human Staff Actions (Reply Email, Change Stage, Add Notes, Pause AI)
      POST to n8n webhooks: `dcs/send-email`, `dcs/update-lead`
```

---

## Core Features & Portal Pages

All primary pages are engineered with a **Zero-Scroll Viewport Layout** (`h-[calc(100vh-84px)]`), designed to fit 100% on standard laptop screens (1366×768 / 1080p) without outer browser scrollbars.

| Route | View | Description & Capabilities |
|---|---|---|
| `/dashboard` | **Executive 360 Overview** | 4 Vibrant Top Hero KPI Cards (Navy Inbound Volume, Amber Action Today, Cyan Qualified Rate with **Animated SVG Progress Ring**, Emerald AI Auto-Pilot). Balanced operational row with Hot Leads/Follow-ups Table, Live Auto-Replies Widget, Pipelines overview, and Leads by Channel breakdown. |
| `/inbox` | **Omnichannel Inbox** | Unified multi-channel communication hub. Integrated channel switcher for **Gmail** (Live), **WhatsApp** (Ready), **Facebook** & **Instagram** (Planned). Left thread queue with status filters (`Needs human`, `AI replied`, `All`, `Archived`). Right detail pane with scrollable customer/AI conversation thread and a **pinned bottom reply composer** for instant human follow-up. |
| `/pipelines/services` | **Services Pipeline (B2B)** | Kanban board for commercial client engagements (`new` → `contacted` → `qualified` → `call_booked` → `proposal_sent` → `negotiation` → `won` / `lost`). Drag-and-drop cards, stage-specific color themes, top accent stripes, and Fit Screen view. |
| `/pipelines/academy` | **Academy Pipeline (B2C)** | Kanban board for training academy admissions (`inquiry` → `details_sent` → `demo_counselling` → `fee_pending` → `enrolled` / `lost`). |
| `/handoffs` | **Human Escalations Queue** | Prioritized queue of conversations escalated by AI agents to human staff. Instant header actions ("Mark Resolved"), urgent priority badges, and unified reason/message cards with zero scroll. |
| `/leads` | **Leads Directory** | Search and filter leads across pipeline, temperature, source, score, and assigned owner. |
| `/leads/[id]` | **Lead Profile & Timeline** | Complete lead facts overview (budget, timeline, authority, decision maker, regulated sector). 4 Sub-tabs: **Timeline** (every human & AI interaction), **Emails** (with Gmail composer), **Meetings**, and **Handoffs**. Controls for stage, owner assignment, follow-up scheduling, and **AI Pause/Resume toggle**. |
| `/settings` | **System & Scoring Settings** | Vibrant, color-coded lead qualification settings: Hot Lead threshold score (`🔥`), Alert notification email (`✉️`), and category-coded scoring rules (pricing ask, demo booked, CEO/decision maker, regulated sector, student filter) with team administration. |

---

## Multi-Agent AI System (n8n Engine)

The system deploys 3 specialized autonomous agents with persistent memory and tools:

1. **Services Sales Agent (`ai:services`)**:
   - Handles B2B corporate and commercial inquiries across all 12 DCS service categories (Web/App Development, Cybersecurity & Pentesting, AI Automation, Digital Marketing, etc.).
   - Qualifies requirements, records buying signals (`decision_maker`, `regulated_sector`, `asked_price_or_call`), and schedules 30-minute discovery calls directly on Google Calendar.
2. **Academy Counsellor Agent (`ai:academy`)**:
   - Manages B2C student inquiries, course selection, and admissions for DCS Academy programs.
   - Schedules demo classes and counselling sessions.
3. **Client Care Agent (`ai:care`)**:
   - Handles existing client inquiries, project support, payment/invoice questions, CV/job submissions, and emergency security incidents.
   - Immediately escalates emergency security requests and human assistance needs to the **Handoffs Queue** with `Urgent` priority.

### Available Agent Tools:
- **`Update Lead`**: Updates lead facts, scoring signals, and stage in the CRM without overwriting existing data.
- **`Escalate to Team`**: Triggers a human handoff in `crm.handoffs` with reason and customer context.
- **`Check Calendar`**: Checks live availability on the `DCS Clients` Google Calendar.
- **`Create Meeting`**: Books confirmed 30-minute Google Meet/phone appointments.
- **`Log Meeting`**: Records confirmed meetings into `crm.meetings`.
- **`Date & Time`**: Resolves relative dates and weekdays based on Pakistan Standard Time (`Asia/Karachi`, UTC+05:00).

---

## Database Architecture (`Railway PostgreSQL`)

The database uses a dedicated `crm` schema with automated functions and triggers:

- **`crm.leads`**: Lead profiles, scores, temperatures (`Hot`, `Warm`, `Cold`), stage tracking, and AI metadata.
- **`crm.emails`**: Inbound/outbound email logs with Gmail IDs, thread tracking, AI suggestions (`ai_suggested_reply`), and status (`new`, `auto_replied`, `needs_human`, `replied`, `archived`).
- **`crm.activities`**: Unified audit log of all messages, system notes, stage advancements, meetings, and handoffs.
- **`crm.handoffs`**: Human intervention requests (`Open` / `Closed`; `Normal` / `Urgent`).
- **`crm.meetings`**: Client meetings and academy demo sessions.
- **`crm.scoring_rules`**: Configurable point weights dynamically summed during lead evaluation.
- **`crm.settings`**: Global portal settings (`hot_score`, `alert_email`).
- **`crm.users`**: Authenticated portal users with role-based permissions (`founder`, `sales`, `ai_specialist`, `content`, `developer`).

### Key Stored Procedures:
- `crm.upsert_lead_by_email(email, name)`: Finds or creates a lead by email address.
- `crm.upsert_lead_by_wa(wa_id, profile_name)`: Finds or creates a lead by WhatsApp number.
- `crm.ai_update_lead(lead_id, data, actor)`: Safely updates lead intelligence fields.
- `crm.raise_handoff(lead_id, channel, reason, last_msg, priority, actor)`: Raises an escalation.
- `crm.after_turn(lead_id)`: Calculates updated score, triggers hot alerts, and returns handoff counts.

---

## Portal API Webhooks (n8n Integration)

Communication between the Next.js portal and n8n is authenticated via HTTP Header Auth (`X-DCS-Key`):

### 1. Send / Reply Email
- **Endpoint:** `POST /webhook/dcs/send-email`
- **Payload:**
  ```json
  {
    "lead_id": "uuid",
    "to": "client@example.com",
    "subject": "Re: Inquiry",
    "body": "Hello...",
    "reply_to_message_id": "gmail_msg_id",
    "user_id": "user_uuid"
  }
  ```
- **Action:** Dispatches email via Gmail API OAuth2, logs activity into `crm.activities`, and updates `crm.emails` status to `replied`.

### 2. Update Lead
- **Endpoint:** `POST /webhook/dcs/update-lead`
- **Payload:**
  ```json
  {
    "lead_id": "uuid",
    "stage": "qualified",
    "pipeline": "services",
    "owner_id": "user_uuid",
    "next_follow_up": "2026-12-01T10:00:00Z",
    "ai_paused": false,
    "note": "Client requested proposal",
    "user_id": "user_uuid"
  }
  ```

### 3. Public Website Lead Form
- **Endpoint:** `POST /webhook/dcs/lead-form`
- **Payload:**
  ```json
  {
    "name": "Jane Doe",
    "email": "jane@company.com",
    "phone": "03001234567",
    "company": "Acme Corp",
    "source": "website",
    "pipeline": "services",
    "interest": "Web Development",
    "message": "Need an e-commerce platform",
    "consent": true
  }
  ```

---

## Local Development & Setup

### 1. Database Initialization
Run the database scripts located in `sql/` on your PostgreSQL database:
1. `sql/01_database_setup.sql`: Creates `crm` schema, tables, and AI stored procedures.
2. `sql/02_portal_auth.sql`: Adds password hashing and user session fields.

### 2. Create User Credentials
Generate a bcrypt password hash:
```bash
npm install
npm run hash -- "YourStrongPassword"
```
Insert the user into PostgreSQL:
```sql
insert into crm.users (name, role, email, password_hash)
values ('Admin Name', 'founder', 'dcsltd.pk@gmail.com', '$2b$12$...');
```

### 3. Environment Variables
Create `.env.local` based on `.env.example`:
```env
# Database Pools (Railway TCP Proxy or Direct PostgreSQL)
DATABASE_URL_RO=postgresql://portal_ro:password@host:port/railway?sslmode=require
DATABASE_URL_RW=postgresql://portal_rw:password@host:port/railway?sslmode=require

# n8n Webhook Gateway
N8N_BASE_URL=https://<your-n8n-instance>/webhook
N8N_API_KEY=your_secure_header_auth_key

# Portal Auth Session
SESSION_SECRET=your_generated_random_session_secret
```

### 4. Run Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Production Deployment (Vercel)

1. Push your repository to GitHub.
2. Connect the repository to **Vercel**.
3. Set the 5 environment variables (`DATABASE_URL_RO`, `DATABASE_URL_RW`, `N8N_BASE_URL`, `N8N_API_KEY`, `SESSION_SECRET`) in **Vercel Project Settings → Environment Variables**.
4. Deploy. The portal runs with automatic edge optimizations and Turbopack production builds.

---

## License & Ownership

Developed for **DREAM CYBER SECURITY (PRIVATE) LIMITED** (DCS). All rights reserved.
