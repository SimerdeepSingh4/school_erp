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
import { DataState, Panel } from "@/components/ui/workspace.jsx";
import { MarkdownPreview } from "@/components/ai/MarkdownPreview.jsx";

export function AIChatPanel({
  token,
  assistantType,
  title,
  description,
  suggestedQuestions = [],
  extraContext = null,
  language = "English",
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
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <Panel
        title="Conversations"
        action={
          <Button type="button" size="sm" variant="outline" onClick={() => { setActiveConvId(""); setError(""); }}>
            <MessageSquarePlus size={14} /> New
          </Button>
        }
      >
        <div className="max-h-[420px] divide-y overflow-y-auto">
          {conversations.length === 0 ? (
            <p className="p-4 text-xs text-muted-foreground">No saved conversations yet.</p>
          ) : conversations.map((c) => (
            <div
              key={c.id}
              className={`flex items-center justify-between gap-2 px-3 py-2.5 text-xs ${activeConvId === c.id ? "bg-muted font-semibold" : "hover:bg-muted/50"}`}
            >
              <button type="button" className="min-w-0 flex-1 truncate text-left" onClick={() => setActiveConvId(c.id)}>
                {c.title}
              </button>
              <button
                type="button"
                aria-label="Delete conversation"
                className="text-muted-foreground hover:text-destructive"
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
      </Panel>

      <Panel title={title} description={description}>
        <div className="flex flex-col gap-3 p-4">
          {suggestedQuestions.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {suggestedQuestions.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={busy}
                  onClick={() => submitPrompt(q)}
                  className="rounded-full border border-border bg-muted/60 px-3 py-1 text-xs hover:bg-muted"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          <div className="min-h-[260px] max-h-[420px] space-y-3 overflow-y-auto rounded-lg border bg-background p-3">
            {!activeConvId && !busy && (
              <DataState>Ask a question or click a suggested prompt above to start.</DataState>
            )}
            {activeConvId && msgQuery.isPending && <DataState kind="loading">Loading messages…</DataState>}
            {messages.map((m) => (
              <div key={m.id} className={`rounded-lg p-3 text-sm ${m.role === "user" ? "ml-8 bg-primary/10" : "mr-8 border bg-card"}`}>
                <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase text-muted-foreground">
                  <span>{m.role === "user" ? "You" : "AI Assistant"}</span>
                  {m.role === "assistant" && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(m.content);
                          setCopiedId(m.id);
                          setTimeout(() => setCopiedId(""), 1200);
                        }}
                        className="inline-flex items-center gap-1 hover:text-foreground"
                      >
                        <Copy size={12} /> {copiedId === m.id ? "Copied" : "Copy"}
                      </button>
                      <button type="button" onClick={() => sendAIMessageFeedback(token, m.id, "up")} className="hover:text-success"><ThumbsUp size={12} /></button>
                      <button type="button" onClick={() => sendAIMessageFeedback(token, m.id, "down")} className="hover:text-destructive"><ThumbsDown size={12} /></button>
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
            className="flex gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Type your question…"
              className="h-10 flex-1 rounded-md border bg-background px-3 text-sm"
            />
            <Button type="submit" disabled={busy || !input.trim()}>
              <Send size={14} /> Send
            </Button>
          </form>
        </div>
      </Panel>
    </div>
  );
}
