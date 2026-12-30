import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, MessageSquarePlus, RefreshCw, Send, ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import {
  deleteAIConversation,
  fetchAIConversations,
  fetchAIMessages,
  sendAIChat,
  sendAIMessageFeedback,
} from "@/api/ai.api.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState } from "@/components/ui/workspace.jsx";
import { MarkdownPreview } from "@/components/ai/MarkdownPreview.jsx";

export function AIChatPanel({
  token,
  assistantType,
  title,
  description,
  suggestedQuestions = [],
  extraContext = null,
  language = "English",
  compact = false,
}) {
  const queryClient = useQueryClient();
  const [activeConvId, setActiveConvId] = useState("");
  const [input, setInput] = useState("");
  const [lastPrompt, setLastPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copiedId, setCopiedId] = useState("");

  const convQuery = useQuery({
    queryKey: ["ai-convs", token, assistantType],
    enabled: Boolean(token),
    queryFn: ({ signal }) => fetchAIConversations(token, { assistantType }, signal),
  });

  const msgQuery = useQuery({
    queryKey: ["ai-msgs", token, activeConvId],
    enabled: Boolean(token && activeConvId),
    queryFn: ({ signal }) => fetchAIMessages(token, activeConvId, signal),
  });

  const conversations = convQuery.data?.conversations ?? [];
  const messages = msgQuery.data?.messages ?? [];

  async function submitPrompt(text) {
    const prompt = String(text ?? input).trim();
    if (!prompt || busy) return;
    setError("");
    setBusy(true);
    setLastPrompt(prompt);
    try {
      const res = await sendAIChat(token, {
        assistantType,
        prompt,
        conversationId: activeConvId || null,
        language,
        extraContext,
      });
      setInput("");
      if (res?.conversation?.id && res.conversation.id !== activeConvId) {
        setActiveConvId(res.conversation.id);
      }
      await queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0] || "").startsWith("ai-") });
    } catch (err) {
      setError(err.message || "AI request failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={compact ? "flex h-full min-h-0 flex-col" : "grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]"}>
      {!compact && <>
      <div className="overflow-hidden rounded-2xl border border-[#d5e0e0] bg-white shadow-xs">
        <div className="flex items-center justify-between gap-2 border-b-2 border-[#FCE883] bg-[#069494] px-4 py-3 text-white">
          <h3 className="text-sm font-extrabold">Conversations</h3>
          <Button
            type="button"
            size="sm"
            className="h-7 rounded-full border-0 bg-[#FCE883] px-2.5 text-xs font-bold text-[#142020] hover:bg-[#B8860B] hover:text-white"
            onClick={() => { setActiveConvId(""); setError(""); }}
          >
            <MessageSquarePlus size={14} /> New
          </Button>
        </div>
        <div className="max-h-[420px] divide-y divide-[#eef3f3] overflow-y-auto">
          {conversations.length === 0 ? (
            <p className="p-4 text-xs text-[#4c5e5e]">No saved conversations yet.</p>
          ) : conversations.map((c) => (
            <div
              key={c.id}
              className={`flex items-center justify-between gap-2 px-3 py-2.5 text-xs transition-colors ${activeConvId === c.id ? "bg-[#FCE883]/35 font-bold text-[#142020]" : "text-[#142020] hover:bg-[#f4f7f7]"}`}
            >
              <button type="button" className="min-w-0 flex-1 truncate text-left" onClick={() => setActiveConvId(c.id)}>
                {c.title}
              </button>
              <button
                type="button"
                aria-label="Delete conversation"
                className="text-[#4c5e5e] hover:text-[#B0435F]"
                onClick={async () => {
                  await deleteAIConversation(token, c.id);
                  if (activeConvId === c.id) setActiveConvId("");
                  await convQuery.refetch();
                }}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      </div>
      </>}

      <div className={compact ? "flex min-h-0 flex-1 flex-col overflow-hidden bg-white" : "overflow-hidden rounded-2xl border border-[#d5e0e0] bg-white shadow-xs"}>
        {!compact && <div className="border-b-2 border-[#FCE883] bg-[#069494] px-5 py-3.5 text-white">
          <h3 className="text-base font-extrabold">{title}</h3>
          {description && <p className="mt-0.5 text-xs text-white/85">{description}</p>}
        </div>}
        <div className={compact ? "flex min-h-0 flex-1 flex-col gap-2 p-2.5" : "flex flex-col gap-3 p-4"}>
          {suggestedQuestions.length > 0 && !activeConvId && (
            <div className="flex flex-wrap gap-1.5">
              {suggestedQuestions.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={busy}
                  onClick={() => submitPrompt(q)}
                  className={compact
                    ? "rounded-full border border-[#FCE883] bg-[#FFF8DB] px-2.5 py-0.5 text-[11px] font-semibold text-[#142020] transition-colors hover:bg-[#FCE883]"
                    : "rounded-full border border-[#FCE883] bg-[#FFF8DB] px-3 py-1 text-xs font-semibold text-[#142020] transition-colors hover:bg-[#FCE883]"}
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          <div className={compact ? "min-h-0 flex-1 space-y-2 overflow-y-auto rounded-xl border border-[#d5e0e0] bg-[#f4f7f7] p-2.5" : "min-h-[260px] max-h-[420px] space-y-3 overflow-y-auto rounded-2xl border border-[#d5e0e0] bg-[#f4f7f7] p-3.5"}>
            {!activeConvId && !busy && suggestedQuestions.length === 0 && (
              <DataState>Ask a question or click a suggested prompt above to start.</DataState>
            )}
            {activeConvId && msgQuery.isPending && <DataState kind="loading">Loading messages…</DataState>}
            {messages.map((m) => (
              <div
                key={m.id}
                className={`${compact ? "rounded-xl p-2.5 text-xs" : "rounded-2xl p-3.5 text-sm"} shadow-2xs ${
                  m.role === "user"
                    ? compact ? "ml-5 bg-[#069494] text-white" : "ml-8 bg-[#069494] text-white"
                    : compact ? "mr-5 border border-[#d5e0e0] border-l-4 border-l-[#B8860B] bg-white text-[#142020]" : "mr-8 border border-[#d5e0e0] border-l-4 border-l-[#B8860B] bg-white text-[#142020]"
                }`}
              >
                <div className={`mb-1 flex items-center justify-between text-[11px] font-bold uppercase ${m.role === "user" ? "text-[#FCE883]" : "text-[#B8860B]"}`}>
                  <span>{m.role === "user" ? "You" : "AI Assistant"}</span>
                  {m.role === "assistant" && (
                    <div className="flex items-center gap-1.5 text-[#4c5e5e]">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(m.content);
                          setCopiedId(m.id);
                          setTimeout(() => setCopiedId(""), 1200);
                        }}
                        className="inline-flex items-center gap-1 hover:text-[#069494]"
                      >
                        <Copy size={12} /> {copiedId === m.id ? "Copied" : "Copy"}
                      </button>
                      <button type="button" onClick={() => sendAIMessageFeedback(token, m.id, "up")} className="hover:text-[#069494]"><ThumbsUp size={12} /></button>
                      <button type="button" onClick={() => sendAIMessageFeedback(token, m.id, "down")} className="hover:text-[#B0435F]"><ThumbsDown size={12} /></button>
                    </div>
                  )}
                </div>
                {m.role === "assistant" ? (
                  <MarkdownPreview content={m.content} />
                ) : (
                  <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{m.content}</pre>
                )}
              </div>
            ))}
            {busy && <DataState kind="loading">Generating AI response…</DataState>}
          </div>

          {error && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-error-surface p-3 text-sm text-destructive">
              <span>{error}</span>
              {lastPrompt && (
                <Button type="button" size="sm" variant="outline" onClick={() => submitPrompt(lastPrompt)}>
                  <RefreshCw size={13} /> Retry
                </Button>
              )}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitPrompt(input);
            }}
            className="flex shrink-0 gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Type your question…"
              className={compact
                ? "h-9 flex-1 rounded-lg border border-[#9cb2b2] bg-white px-3 text-xs text-[#142020] placeholder:text-[#6b7f7f] focus:border-[#069494] focus:outline-none"
                : "h-10 flex-1 rounded-xl border border-[#9cb2b2] bg-white px-3.5 text-sm text-[#142020] placeholder:text-[#6b7f7f] focus:border-[#069494] focus:outline-none"}
            />
            <Button
              type="submit"
              disabled={busy || !input.trim()}
              className={compact
                ? "h-9 rounded-lg border-0 bg-[#069494] px-3 text-xs font-bold text-white shadow-xs hover:bg-[#B8860B]"
                : "rounded-xl border-0 bg-[#069494] px-4 font-bold text-white shadow-xs hover:bg-[#B8860B]"}
            >
              <Send size={compact ? 13 : 14} /> Send
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
