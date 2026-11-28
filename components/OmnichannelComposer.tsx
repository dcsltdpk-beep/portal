"use client";
import { useActionState, useEffect, useRef } from "react";
import { sendOmniReply, type ActionState } from "@/lib/actions";

type Props = {
  leadId?: string | null;
  channel: "whatsapp" | "facebook" | "instagram" | "email";
  placeholder?: string;
  buttonLabel?: string;
  rows?: number;
};

export default function OmnichannelComposer({
  leadId,
  channel,
  placeholder,
  buttonLabel,
  rows = 2,
}: Props) {
  const [state, action, pending] = useActionState<ActionState, FormData>(sendOmniReply, undefined);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok) {
      form.current?.reset();
    }
  }, [state]);

  const channelConfig = {
    whatsapp: {
      name: "WhatsApp",
      color: "text-emerald-700 bg-emerald-50 border-emerald-200/80",
      btn: "bg-emerald-600 hover:bg-emerald-700 text-white",
    },
    facebook: {
      name: "Facebook Messenger",
      color: "text-blue-700 bg-blue-50 border-blue-200/80",
      btn: "bg-blue-600 hover:bg-blue-700 text-white",
    },
    instagram: {
      name: "Instagram Direct",
      color: "text-pink-700 bg-pink-50 border-pink-200/80",
      btn: "bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 text-white",
    },
    email: {
      name: "Email",
      color: "text-red-700 bg-red-50 border-red-200/80",
      btn: "bg-navy-950 hover:bg-navy-900 text-white",
    },
  }[channel] ?? {
    name: "Chat",
    color: "text-slate-700 bg-slate-50 border-slate-200",
    btn: "bg-navy-950 hover:bg-navy-900 text-white",
  };

  return (
    <form ref={form} action={action} className="space-y-2">
      <input type="hidden" name="lead_id" value={leadId ?? ""} />
      <input type="hidden" name="channel" value={channel} />

      <div className="flex items-center justify-between gap-2">
        <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold border ${channelConfig.color}`}>
          <span className="h-1.5 w-1.5 rounded-full bg-current animate-pulse" />
          Reply via {channelConfig.name}
        </span>
        <span className="text-[10px] text-slate-400">Logged to Lead Timeline</span>
      </div>

      <textarea
        name="content"
        rows={rows}
        required
        placeholder={placeholder ?? `Type a message to reply on ${channelConfig.name}...`}
        className="input font-[inherit] text-xs resize-y transition focus:ring-1"
      />

      <div className="flex items-center justify-between gap-3 pt-0.5">
        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={pending || !leadId}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition shadow-xs disabled:opacity-50 disabled:cursor-not-allowed ${channelConfig.btn}`}
          >
            {pending ? (
              <>
                <svg className="animate-spin -ml-0.5 mr-1 h-3 w-3 text-white" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                </svg>
                Sending...
              </>
            ) : (
              <>
                <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                </svg>
                {buttonLabel ?? `Send via ${channelConfig.name}`}
              </>
            )}
          </button>
          {state?.ok && <span className="text-xs font-semibold text-emerald-600">✓ Message sent & recorded</span>}
          {state?.error && <span className="text-xs font-semibold text-red-600">{state.error}</span>}
        </div>
        <span className="text-[10px] text-slate-400">Live multi-agent sync</span>
      </div>
    </form>
  );
}
