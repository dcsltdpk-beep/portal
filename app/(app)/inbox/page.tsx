import Link from "next/link";
import { requireSession, leadScope } from "@/lib/auth";
import { q, q1 } from "@/lib/db";
import EmailComposer from "@/components/EmailComposer";
import OmnichannelComposer from "@/components/OmnichannelComposer";
import { archiveEmail } from "@/lib/actions";
import { ago } from "@/lib/format";
import type { Activity, Email } from "@/lib/types";

type ChannelTab = {
  id: string;
  label: string;
  status: "active" | "live" | "ready";
  badge?: string;
  color: string;
};

const CHANNELS: ChannelTab[] = [
  { id: "all", label: "All Channels", status: "active", color: "text-navy-950" },
  { id: "gmail", label: "Gmail", status: "live", badge: "Live", color: "text-red-500" },
  { id: "whatsapp", label: "WhatsApp", status: "live", badge: "Live", color: "text-emerald-500" },
  { id: "facebook", label: "Facebook", status: "live", badge: "Live", color: "text-blue-600" },
  { id: "instagram", label: "Instagram", status: "live", badge: "Live", color: "text-pink-500" },
];

const FILTERS: Record<string, { label: string }> = {
  waiting: { label: "Needs human" },
  auto: { label: "AI replied" },
  all: { label: "All conversations" },
  archived: { label: "Archived" },
};

function formatAgent(sentBy?: string | null) {
  if (!sentBy) return "";
  const clean = sentBy.replace(/^ai:/, "").replace(/_/g, " ");
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export type UnifiedThread = {
  id: string;
  sourceType: "email" | "activity";
  rawId: number;
  channel: "email" | "whatsapp" | "facebook" | "instagram";
  direction: "in" | "out";
  senderName: string;
  senderContact: string;
  subject: string;
  snippet: string;
  bodyText: string;
  status: "new" | "auto_replied" | "needs_human" | "replied" | "archived";
  aiSuggestedReply: string | null;
  sentBy: string | null;
  createdAt: string;
  leadId: string | null;
  leadName: string | null;
  leadCompany: string | null;
  leadScore: number | null;
  leadStage: string | null;
  leadPipeline: string | null;
  gmailMessageId?: string | null;
  gmailThreadId?: string | null;
};

type RawEmail = {
  id: number;
  lead_id: string | null;
  gmail_message_id: string | null;
  gmail_thread_id: string | null;
  from_addr: string | null;
  to_addr: string | null;
  subject: string | null;
  body_text: string | null;
  ai_category: string | null;
  ai_suggested_reply: string | null;
  status: string;
  sent_by: string | null;
  created_at: string;
  lead_name: string | null;
  lead_company: string | null;
  lead_score: number | null;
  lead_stage: string | null;
  lead_pipeline: string | null;
};

type RawActivity = {
  id: number;
  lead_id: string;
  channel: string;
  direction: string | null;
  actor: string | null;
  content: string | null;
  created_at: string;
  lead_name: string | null;
  lead_company: string | null;
  lead_score: number | null;
  lead_stage: string | null;
  lead_pipeline: string | null;
  contact: string | null;
  status: string;
  sent_by: string | null;
  ai_reply: string | null;
};

export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<{ f?: string; channel?: string; open?: string }>;
}) {
  const s = await requireSession();
  const scope = leadScope(s, "l", 1);
  const { f = "waiting", channel = "all", open } = await searchParams;

  // 1. Fetch raw inbound emails
  const emailsPromise = q<RawEmail>(`
    select
      e.id,
      e.lead_id,
      e.gmail_message_id,
      e.gmail_thread_id,
      e.from_addr,
      e.to_addr,
      e.subject,
      e.body_text,
      e.ai_category,
      e.ai_suggested_reply,
      e.status,
      e.sent_by,
      e.created_at,
      l.name as lead_name,
      l.company as lead_company,
      l.score as lead_score,
      l.stage as lead_stage,
      l.pipeline as lead_pipeline
    from crm.emails e
    left join crm.leads l on l.id = e.lead_id
    where e.direction = 'in' and ${scope.sql}
    order by e.created_at desc limit 150
  `, scope.params);

  // 2. Fetch raw inbound activities for WhatsApp, Facebook, Instagram
  const activitiesPromise = q<RawActivity>(`
    select
      a.id,
      a.lead_id,
      a.channel,
      a.direction,
      a.actor,
      a.content,
      a.created_at,
      l.name as lead_name,
      l.company as lead_company,
      l.score as lead_score,
      l.stage as lead_stage,
      l.pipeline as lead_pipeline,
      coalesce(l.phone, l.wa_id, l.email, 'Inbound Contact') as contact,
      case
        when exists (
          select 1 from crm.activities r 
          where r.lead_id = a.lead_id 
            and r.channel = a.channel 
            and r.direction = 'out' 
            and r.created_at >= a.created_at
        ) then 'auto_replied'
        when exists (
          select 1 from crm.handoffs h 
          where h.lead_id = a.lead_id and h.status = 'Open'
        ) then 'needs_human'
        else 'new'
      end as status,
      (
        select r.actor from crm.activities r 
        where r.lead_id = a.lead_id 
          and r.channel = a.channel 
          and r.direction = 'out' 
          and r.created_at >= a.created_at 
        order by r.created_at asc limit 1
      ) as sent_by,
      (
        select r.content from crm.activities r 
        where r.lead_id = a.lead_id 
          and r.channel = a.channel 
          and r.direction = 'out' 
          and r.created_at >= a.created_at 
        order by r.created_at asc limit 1
      ) as ai_reply
    from crm.activities a
    join crm.leads l on l.id = a.lead_id
    where a.type = 'message'
      and a.direction = 'in'
      and a.channel in ('whatsapp', 'facebook', 'instagram')
      and ${scope.sql}
    order by a.created_at desc limit 150
  `, scope.params);

  const [rawEmails, rawActivities] = await Promise.all([emailsPromise, activitiesPromise]);

  // 3. Map into unified threads
  const emailThreads: UnifiedThread[] = rawEmails.map((e) => ({
    id: `email-${e.id}`,
    sourceType: "email",
    rawId: e.id,
    channel: "email",
    direction: "in",
    senderName: e.lead_name || e.from_addr?.split("@")[0] || "Customer",
    senderContact: e.from_addr || "",
    subject: e.subject || "(no subject)",
    snippet: (e.body_text || "").replace(/\s+/g, " ").trim().slice(0, 110),
    bodyText: e.body_text || "",
    status: (e.status as UnifiedThread["status"]) || "new",
    aiSuggestedReply: e.ai_suggested_reply,
    sentBy: e.sent_by,
    createdAt: e.created_at,
    leadId: e.lead_id,
    leadName: e.lead_name,
    leadCompany: e.lead_company,
    leadScore: e.lead_score,
    leadStage: e.lead_stage,
    leadPipeline: e.lead_pipeline,
    gmailMessageId: e.gmail_message_id,
    gmailThreadId: e.gmail_thread_id,
  }));

  const activityThreads: UnifiedThread[] = rawActivities.map((a) => {
    const ch = (a.channel === "whatsapp" || a.channel === "facebook" || a.channel === "instagram" ? a.channel : "whatsapp") as UnifiedThread["channel"];
    const channelTitle = ch === "whatsapp" ? "WhatsApp Inquiry" : ch === "facebook" ? "Facebook Messenger" : "Instagram DM";
    return {
      id: `act-${a.id}`,
      sourceType: "activity",
      rawId: a.id,
      channel: ch,
      direction: "in",
      senderName: a.lead_name || a.contact || "Customer",
      senderContact: a.contact || "",
      subject: channelTitle,
      snippet: (a.content || "").replace(/\s+/g, " ").trim().slice(0, 110),
      bodyText: a.content || "",
      status: (a.status as UnifiedThread["status"]) || "new",
      aiSuggestedReply: a.ai_reply,
      sentBy: a.sent_by,
      createdAt: a.created_at,
      leadId: a.lead_id,
      leadName: a.lead_name,
      leadCompany: a.lead_company,
      leadScore: a.lead_score,
      leadStage: a.lead_stage,
      leadPipeline: a.lead_pipeline,
    };
  });

  const allThreads = [...emailThreads, ...activityThreads].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  // Compute counts per channel
  const channelCounts = {
    all: allThreads.length,
    gmail: allThreads.filter((t) => t.channel === "email").length,
    whatsapp: allThreads.filter((t) => t.channel === "whatsapp").length,
    facebook: allThreads.filter((t) => t.channel === "facebook").length,
    instagram: allThreads.filter((t) => t.channel === "instagram").length,
  };

  // Filter by selected channel
  const threadsInChannel = allThreads.filter((t) => {
    if (channel === "all") return true;
    if (channel === "gmail") return t.channel === "email";
    return t.channel === channel;
  });

  // Compute status counts for the current channel tab
  const filterCounts = {
    waiting: threadsInChannel.filter((t) => t.status === "new" || t.status === "needs_human").length,
    auto: threadsInChannel.filter((t) => t.status === "auto_replied").length,
    all: threadsInChannel.length,
    archived: threadsInChannel.filter((t) => t.status === "archived").length,
  };

  // Apply selected status filter
  const displayedThreads = threadsInChannel.filter((t) => {
    if (f === "waiting") return t.status === "new" || t.status === "needs_human";
    if (f === "auto") return t.status === "auto_replied";
    if (f === "archived") return t.status === "archived";
    return true; // "all"
  });

  const selected = displayedThreads.find((t) => t.id === open) ?? displayedThreads[0];

  // 4. If thread is selected, fetch full conversation history
  let conversationItems: Array<{
    id: string | number;
    actor: string;
    content: string;
    created_at: string;
    direction: "in" | "out";
    channel: string;
  }> = [];

  if (selected) {
    if (selected.sourceType === "email") {
      // Fetch full email thread if available
      const relatedEmails = await q<Email>(
        `select * from crm.emails 
         where id = $1
            or (gmail_thread_id is not null and gmail_thread_id = $2)
            or ($3::uuid is not null and lead_id = $3::uuid)
         order by created_at asc limit 20`,
        [selected.rawId, selected.gmailThreadId || "none", selected.leadId || null]
      );
      if (relatedEmails.length > 0) {
        conversationItems = relatedEmails.map((e) => ({
          id: e.id,
          actor: e.direction === "in" ? (e.from_addr || "Customer") : (e.sent_by || "DCS Team"),
          content: e.body_text || "",
          created_at: e.created_at,
          direction: e.direction,
          channel: "email",
        }));
      } else {
        conversationItems = [
          {
            id: selected.rawId,
            actor: selected.senderContact,
            content: selected.bodyText,
            created_at: selected.createdAt,
            direction: "in",
            channel: "email",
          },
        ];
        if (selected.status === "auto_replied" && selected.aiSuggestedReply) {
          conversationItems.push({
            id: `reply-${selected.rawId}`,
            actor: selected.sentBy || "ai:router",
            content: selected.aiSuggestedReply,
            created_at: selected.createdAt,
            direction: "out",
            channel: "email",
          });
        }
      }
    } else {
      // Activity chat history (WhatsApp, FB, IG)
      const relatedActs = selected.leadId
        ? await q<Activity>(
            `select * from crm.activities 
             where lead_id = $1::uuid and channel = $2 and type = 'message'
             order by created_at asc limit 50`,
            [selected.leadId, selected.channel]
          )
        : [];
      if (relatedActs.length > 0) {
        conversationItems = relatedActs.map((a) => ({
          id: a.id,
          actor: a.actor || (a.direction === "in" ? "Customer" : "AI Agent"),
          content: a.content || "",
          created_at: a.created_at,
          direction: (a.direction as "in" | "out") || "in",
          channel: a.channel || selected.channel,
        }));
      } else {
        conversationItems = [
          {
            id: selected.rawId,
            actor: selected.senderName,
            content: selected.bodyText,
            created_at: selected.createdAt,
            direction: "in",
            channel: selected.channel,
          },
        ];
        if (selected.aiSuggestedReply) {
          conversationItems.push({
            id: `reply-${selected.rawId}`,
            actor: selected.sentBy || "ai:router",
            content: selected.aiSuggestedReply,
            created_at: selected.createdAt,
            direction: "out",
            channel: selected.channel,
          });
        }
      }
    }
  }

  return (
    <div className="flex flex-col h-[calc(100vh-84px)] max-h-[calc(100vh-84px)] overflow-hidden">
      {/* Top Header Bar & Omnichannel Tabs */}
      <div className="mb-2.5 shrink-0 flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-black text-navy-950 tracking-tight">Omnichannel Inbox</h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Unified 4-Channel Live
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            Real-time multi-agent conversations across Gmail, WhatsApp Business, Facebook & Instagram DMs.
          </p>
        </div>

        {/* Channel Switcher Tabs */}
        <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200/80 shadow-2xs">
          {CHANNELS.map((c) => {
            const isActive = channel === c.id;
            const count = channelCounts[c.id as keyof typeof channelCounts] ?? 0;
            return (
              <Link
                key={c.id}
                href={`?channel=${c.id}&f=${f}`}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                  isActive
                    ? "bg-navy-950 text-gold shadow-xs"
                    : "text-slate-600 hover:bg-slate-100 hover:text-navy-950"
                }`}
              >
                {c.id === "all" && (
                  <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                  </svg>
                )}
                {c.id === "gmail" && (
                  <svg className="h-3 w-3 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                )}
                {c.id === "whatsapp" && (
                  <svg className="h-3 w-3 text-emerald-500" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.598 2.664-.698c.969.585 1.961.933 3.018.933h.005c3.18 0 5.767-2.587 5.768-5.766.001-3.181-2.585-5.767-5.768-5.767zm0 10.375c-.947 0-1.874-.255-2.684-.736l-.192-.114-1.992.523.532-1.942-.125-.199c-.529-.841-.807-1.815-.807-2.82 0-2.898 2.358-5.257 5.259-5.257 2.898 0 5.257 2.359 5.257 5.258 0 2.899-2.359 5.258-5.258 5.258z" />
                  </svg>
                )}
                {c.id === "facebook" && (
                  <svg className="h-3 w-3 text-blue-600" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M22 12c0-5.523-4.477-10-10-10S2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.878v-6.987h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.988C18.343 21.128 22 16.991 22 12z" />
                  </svg>
                )}
                {c.id === "instagram" && (
                  <svg className="h-3 w-3 text-pink-500" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069z" />
                  </svg>
                )}
                <span>{c.label}</span>
                <span
                  className={`rounded px-1.5 py-0.2 text-[9px] font-bold ${
                    isActive ? "bg-white/20 text-gold" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {count}
                </span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Filter Tabs Bar & Channel Status Pill */}
      <div className="mb-2.5 shrink-0 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-1.5">
          {Object.entries(FILTERS).map(([k, v]) => {
            const count = filterCounts[k as keyof typeof filterCounts] ?? 0;
            const isActive = k === f;
            return (
              <Link
                key={k}
                href={`?channel=${channel}&f=${k}`}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  isActive
                    ? "bg-navy-950 text-white shadow-xs"
                    : "bg-white text-slate-600 hover:bg-slate-50 border border-slate-200/80 shadow-2xs"
                }`}
              >
                <span>{v.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.1 text-[10px] font-bold ${
                    isActive
                      ? "bg-white/20 text-white"
                      : k === "waiting" && count > 0
                      ? "bg-amber-100 text-amber-800"
                      : k === "auto" && count > 0
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {count}
                </span>
              </Link>
            );
          })}
        </div>

        {/* Live Channel Gateway Badges */}
        <div className="hidden sm:flex items-center gap-2">
          {channel === "whatsapp" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Phone ID: 1334630573074509 · Webhook: /dcs/whatsapp
            </span>
          )}
          {channel === "facebook" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2 py-0.5 text-[10px] font-bold text-blue-800">
              <span className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-pulse" />
              Graph v27.0 · Token: dcs_meta_2026_secure
            </span>
          )}
          {channel === "instagram" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-pink-50 border border-pink-200 px-2 py-0.5 text-[10px] font-bold text-pink-800">
              <span className="h-1.5 w-1.5 rounded-full bg-pink-500 animate-pulse" />
              Instagram DMs & Comments Live
            </span>
          )}
          {channel === "gmail" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-50 border border-red-200 px-2 py-0.5 text-[10px] font-bold text-red-800">
              <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse" />
              Gmail OAuth2 Sync Active
            </span>
          )}
          {channel === "all" && (
            <span className="text-[11px] text-slate-400">
              Showing {displayedThreads.length} unified threads
            </span>
          )}
        </div>
      </div>

      {/* Main 2-Pane Zero-Scroll Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-3 flex-1 min-h-0 overflow-hidden">
        {/* Left Pane: Omnichannel Thread Queue */}
        <div className="card p-0 flex flex-col h-full min-h-0 overflow-hidden bg-white shadow-xs border border-slate-200/80">
          <div className="px-3 py-2 border-b border-slate-100 bg-slate-50/60 flex items-center justify-between shrink-0 text-xs text-slate-500 font-semibold">
            <span>Conversations Queue ({displayedThreads.length})</span>
            <span className="text-[10px] text-slate-400 flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Auto-synced
            </span>
          </div>

          <ul className="flex-1 min-h-0 divide-y divide-slate-100 overflow-y-auto">
            {displayedThreads.map((t) => {
              const isSelected = selected?.id === t.id;
              return (
                <li key={t.id}>
                  <Link
                    href={`?channel=${channel}&f=${f}&open=${t.id}`}
                    className={`block p-3 transition hover:bg-slate-50/80 ${
                      isSelected
                        ? "bg-navy-50/80 border-l-4 border-navy-950 shadow-2xs"
                        : "border-l-4 border-transparent"
                    }`}
                  >
                    <div className="flex justify-between items-center gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {/* Channel Badge Icon */}
                        {t.channel === "email" && (
                          <span className="inline-flex items-center rounded bg-red-50 border border-red-200/80 px-1 py-0.2 text-[9px] font-bold text-red-700 shrink-0">
                            Gmail
                          </span>
                        )}
                        {t.channel === "whatsapp" && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 border border-emerald-200/80 px-1 py-0.2 text-[9px] font-bold text-emerald-700 shrink-0">
                            WhatsApp
                          </span>
                        )}
                        {t.channel === "facebook" && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-blue-50 border border-blue-200/80 px-1 py-0.2 text-[9px] font-bold text-blue-700 shrink-0">
                            Facebook
                          </span>
                        )}
                        {t.channel === "instagram" && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-pink-50 border border-pink-200/80 px-1 py-0.2 text-[9px] font-bold text-pink-700 shrink-0">
                            Instagram
                          </span>
                        )}
                        <span className={`text-xs truncate font-bold ${isSelected ? "text-navy-950" : "text-slate-800"}`}>
                          {t.senderName}
                        </span>
                      </div>
                      <span className="shrink-0 text-[10px] text-slate-400">{ago(t.createdAt)}</span>
                    </div>

                    <p className="truncate text-xs font-semibold text-slate-700 mt-1">{t.subject}</p>
                    <p className="truncate text-[11px] text-slate-400 mt-0.5">{t.snippet}</p>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {/* Status Badges */}
                      {t.status === "auto_replied" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 text-[10px] font-semibold text-emerald-700">
                          <svg className="w-2.5 h-2.5 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                          </svg>
                          AI Replied{t.sentBy ? ` · ${formatAgent(t.sentBy)}` : ""}
                        </span>
                      )}
                      {t.status === "needs_human" && t.aiSuggestedReply && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-300 px-1.5 py-0.2 text-[10px] font-semibold text-amber-800">
                          AI draft ready
                        </span>
                      )}
                      {t.status === "needs_human" && !t.aiSuggestedReply && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-1.5 py-0.2 text-[10px] font-semibold text-amber-800">
                          Needs human
                        </span>
                      )}
                      {t.status === "new" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-1.5 py-0.2 text-[10px] font-semibold text-blue-700">
                          New
                        </span>
                      )}
                      {t.status === "replied" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 border border-purple-200 px-1.5 py-0.2 text-[10px] font-semibold text-purple-700">
                          Replied
                        </span>
                      )}

                      {/* Lead Score Badge */}
                      {typeof t.leadScore === "number" && t.leadScore > 0 && (
                        <span className={`rounded px-1.5 py-0.2 text-[9px] font-bold ${
                          t.leadScore >= 50
                            ? "bg-amber-100 text-amber-900 border border-amber-300"
                            : "bg-slate-100 text-slate-700"
                        }`}>
                          {t.leadScore >= 50 ? "🔥 " : ""}{t.leadScore} pts
                        </span>
                      )}

                      {/* Pipeline Badge */}
                      {t.leadPipeline && (
                        <span className="text-[9px] text-slate-400 capitalize font-medium">
                          {t.leadPipeline}
                        </span>
                      )}
                    </div>
                  </Link>
                </li>
              );
            })}

            {displayedThreads.length === 0 && (
              <li className="p-8 text-center">
                <div className="mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-slate-50 text-slate-400 border border-slate-200/60">
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
                  </svg>
                </div>
                <p className="text-xs font-bold text-navy-950">
                  {f === "waiting" ? "All caught up!" : "No conversations found"}
                </p>
                <p className="text-[11px] text-slate-500 mt-1 max-w-xs mx-auto">
                  {channel === "whatsapp" && "WhatsApp webhook is active. Inbound chats to DCS phone number will appear here."}
                  {channel === "facebook" && "Facebook Graph webhook is listening. Messenger inquiries will appear here."}
                  {channel === "instagram" && "Instagram DMs webhook is listening. Direct messages will route here."}
                  {channel === "gmail" && "No Gmail inquiries match this filter."}
                  {channel === "all" && "No conversations match the current filter."}
                </p>
              </li>
            )}
          </ul>
        </div>

        {/* Right Pane: Selected Conversation Details & Active Chat Thread */}
        {selected ? (
          <div className="card p-0 flex flex-col h-full min-h-0 overflow-hidden bg-white shadow-xs border border-slate-200/80">
            {/* Thread Header */}
            <div className="p-3.5 border-b border-slate-100 bg-white shrink-0 flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  {selected.channel === "email" && (
                    <span className="inline-flex items-center rounded bg-red-50 border border-red-200/80 px-1.5 py-0.2 text-[10px] font-bold text-red-700 shrink-0">
                      Gmail
                    </span>
                  )}
                  {selected.channel === "whatsapp" && (
                    <span className="inline-flex items-center rounded bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.2 text-[10px] font-bold text-emerald-700 shrink-0">
                      WhatsApp Business
                    </span>
                  )}
                  {selected.channel === "facebook" && (
                    <span className="inline-flex items-center rounded bg-blue-50 border border-blue-200/80 px-1.5 py-0.2 text-[10px] font-bold text-blue-700 shrink-0">
                      Facebook Messenger
                    </span>
                  )}
                  {selected.channel === "instagram" && (
                    <span className="inline-flex items-center rounded bg-pink-50 border border-pink-200/80 px-1.5 py-0.2 text-[10px] font-bold text-pink-700 shrink-0">
                      Instagram Direct
                    </span>
                  )}
                  <h2 className="text-sm sm:text-base font-bold text-navy-950 truncate">
                    {selected.subject}
                  </h2>
                </div>
                <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-800">{selected.senderName}</span>
                  {selected.senderContact && (
                    <>
                      <span>·</span>
                      <span className="text-slate-400 font-mono text-[11px]">{selected.senderContact}</span>
                    </>
                  )}
                  <span>·</span>
                  <span>{ago(selected.createdAt)}</span>
                  {selected.leadId && (
                    <>
                      <span>·</span>
                      <Link
                        className="font-bold text-navy hover:text-gold-dark transition hover:underline inline-flex items-center gap-1"
                        href={`/leads/${selected.leadId}`}
                      >
                        <span>Open Lead Profile</span>
                        <span>&rarr;</span>
                      </Link>
                    </>
                  )}
                </div>
              </div>

              {/* Action Toolbar */}
              <div className="flex items-center gap-2 shrink-0">
                {selected.sourceType === "email" && (
                  <form action={archiveEmail}>
                    <input type="hidden" name="id" value={selected.rawId} />
                    <button className="btn-ghost py-1 px-2.5 text-xs text-slate-600 hover:text-navy-950">
                      Archive
                    </button>
                  </form>
                )}
                {selected.leadScore && (
                  <span className="rounded-lg bg-navy-50 border border-navy-border/40 px-2.5 py-1 text-xs font-bold text-navy-950">
                    Lead Score: {selected.leadScore} pts
                  </span>
                )}
              </div>
            </div>

            {/* Scrollable Conversation Stream */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3.5 bg-slate-50/60">
              {conversationItems.map((item, idx) => {
                const isCustomer = item.direction === "in";
                return (
                  <div
                    key={`${item.id}-${idx}`}
                    className={`flex flex-col ${isCustomer ? "items-start" : "items-end"}`}
                  >
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mb-1 px-1">
                      <span className="font-bold text-slate-600">
                        {isCustomer ? item.actor : `AI Agent (${formatAgent(item.actor) || "Assistant"})`}
                      </span>
                      <span>·</span>
                      <span>{ago(item.created_at)}</span>
                    </div>

                    <div
                      className={`max-w-[85%] rounded-2xl p-3.5 shadow-2xs ${
                        isCustomer
                          ? "bg-white border border-slate-200/80 text-slate-800 rounded-tl-xs"
                          : "bg-navy-950 text-white rounded-tr-xs"
                      }`}
                    >
                      <pre className={`whitespace-pre-wrap font-sans text-xs sm:text-sm leading-relaxed ${
                        isCustomer ? "text-slate-800" : "text-slate-100"
                      }`}>
                        {item.content}
                      </pre>

                      {!isCustomer && (
                        <div className="mt-2 pt-2 border-t border-white/10 flex items-center justify-between text-[10px] text-gold">
                          <span className="inline-flex items-center gap-1">
                            <svg className="w-2.5 h-2.5 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                            </svg>
                            Delivered via {selected.channel === "email" ? "Gmail" : selected.channel === "whatsapp" ? "WhatsApp Cloud API" : "Meta Graph API"}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Anchored Bottom Reply Composer */}
            <div className="p-3 border-t border-slate-200/80 bg-white shrink-0 shadow-2xs">
              {selected.channel === "email" ? (
                selected.status === "auto_replied" ? (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-xs font-bold text-navy-950">Send Human Follow-Up Email</span>
                      <span className="text-[10px] text-slate-400">Step in or send quote proposal</span>
                    </div>
                    <EmailComposer
                      key={selected.id}
                      leadId={selected.leadId}
                      to={selected.senderContact}
                      replyToMessageId={selected.gmailMessageId}
                      compact
                      rows={2}
                      placeholder="Type a follow-up to continue this thread with the customer..."
                      buttonLabel="Send follow-up"
                    />
                  </div>
                ) : (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-xs font-bold text-navy-950">
                        {selected.aiSuggestedReply
                          ? `AI Suggested Draft (${formatAgent(selected.sentBy) || "Agent"}) — Review & Send`
                          : "Send Reply to Customer"}
                      </span>
                      {selected.aiSuggestedReply && (
                        <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.2 rounded">
                          AI drafted
                        </span>
                      )}
                    </div>
                    <EmailComposer
                      key={selected.id}
                      leadId={selected.leadId}
                      to={selected.senderContact}
                      replyToMessageId={selected.gmailMessageId}
                      initialBody={selected.aiSuggestedReply}
                      compact
                      rows={3}
                      placeholder="Write your reply..."
                      buttonLabel={selected.aiSuggestedReply ? "Approve & Send" : "Send reply"}
                    />
                  </div>
                )
              ) : (
                /* Omnichannel Composer for WhatsApp, Facebook, Instagram */
                <OmnichannelComposer
                  key={selected.id}
                  leadId={selected.leadId}
                  channel={selected.channel}
                  rows={2}
                  placeholder={`Write a message to reply on ${selected.channel === "whatsapp" ? "WhatsApp" : selected.channel === "facebook" ? "Facebook" : "Instagram"}...`}
                  buttonLabel={`Send via ${selected.channel === "whatsapp" ? "WhatsApp" : selected.channel === "facebook" ? "Facebook" : "Instagram"}`}
                />
              )}
            </div>
          </div>
        ) : (
          <div className="card flex flex-col items-center justify-center p-8 text-center bg-white border border-slate-200/80">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-50 border border-slate-200 text-slate-400 mb-3">
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
            </div>
            <h3 className="text-sm font-bold text-navy-950">Select a conversation</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-xs">
              Choose a conversation from the left queue to view real-time chat history and reply across channels.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
