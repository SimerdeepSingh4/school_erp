import { useEffect, useState } from "react";
import { fetchCommunicationSettings, saveCommunicationSettings } from "@/api/adminControls.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel } from "@/components/ui/workspace.jsx";

export function AdminCommunicationsPanel({ token }) {
  const [config, setConfig] = useState(null);
  const [smtpPassword, setSmtpPassword] = useState("");
  const [smsApiKey, setSmsApiKey] = useState("");
  const [whatsappApiKey, setWhatsappApiKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetchCommunicationSettings(token, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setConfig(res.communication);
          setError("");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || "Could not load communication settings.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token]);

  async function handleSave(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const payload = {
        ...config,
        smtp: { ...config.smtp, ...(smtpPassword ? { password: smtpPassword } : {}) },
        sms: { ...config.sms, ...(smsApiKey ? { apiKey: smsApiKey } : {}) },
        whatsapp: { ...config.whatsapp, ...(whatsappApiKey ? { apiKey: whatsappApiKey } : {}) },
      };
      const res = await saveCommunicationSettings(token, payload);
      setConfig(res.communication);
      setSmtpPassword("");
      setSmsApiKey("");
      setWhatsappApiKey("");
      setNotice("Communication settings saved.");
    } catch (err) {
      setError(err.message || "Could not save settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Communication settings"
        context="Configure SMTP, SMS, WhatsApp gateways and notification templates"
      />
      {error && <DataState kind="error">{error}</DataState>}
      {notice && <p role="status" className="rounded-md bg-success-surface p-3 text-sm text-success">{notice}</p>}
      {loading || !config ? (
        <Panel><DataState kind="loading">Loading communication settings…</DataState></Panel>
      ) : (
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="Email (SMTP)" description={config.smtp.hasPassword ? "Password configured" : "No password saved"}>
              <div className="grid gap-3 p-4 text-sm">
                <label className="flex items-center gap-2 font-semibold">
                  <input type="checkbox" checked={config.smtp.enabled} onChange={(e) => setConfig({ ...config, smtp: { ...config.smtp, enabled: e.target.checked } })} />
                  Enable email notifications
                </label>
                <label className="grid gap-1">Host<input className="h-9 rounded-md border bg-background px-2" value={config.smtp.host} onChange={(e) => setConfig({ ...config, smtp: { ...config.smtp, host: e.target.value } })} placeholder="smtp.example.com" /></label>
                <label className="grid gap-1">Port<input type="number" className="h-9 rounded-md border bg-background px-2" value={config.smtp.port} onChange={(e) => setConfig({ ...config, smtp: { ...config.smtp, port: Number(e.target.value) } })} /></label>
                <label className="grid gap-1">From email<input type="email" className="h-9 rounded-md border bg-background px-2" value={config.smtp.fromEmail} onChange={(e) => setConfig({ ...config, smtp: { ...config.smtp, fromEmail: e.target.value } })} /></label>
                <label className="grid gap-1">Password (leave blank to keep)<input type="password" className="h-9 rounded-md border bg-background px-2" value={smtpPassword} onChange={(e) => setSmtpPassword(e.target.value)} placeholder="••••••••" /></label>
              </div>
            </Panel>

            <Panel title="SMS Gateway" description={config.sms.hasApiKey ? "API key configured" : "No API key saved"}>
              <div className="grid gap-3 p-4 text-sm">
                <label className="flex items-center gap-2 font-semibold">
                  <input type="checkbox" checked={config.sms.enabled} onChange={(e) => setConfig({ ...config, sms: { ...config.sms, enabled: e.target.checked } })} />
                  Enable SMS alerts
                </label>
                <label className="grid gap-1">Provider<input className="h-9 rounded-md border bg-background px-2" value={config.sms.provider} onChange={(e) => setConfig({ ...config, sms: { ...config.sms, provider: e.target.value } })} /></label>
                <label className="grid gap-1">Sender ID<input className="h-9 rounded-md border bg-background px-2" value={config.sms.senderId} onChange={(e) => setConfig({ ...config, sms: { ...config.sms, senderId: e.target.value } })} placeholder="SCHERP" /></label>
                <label className="grid gap-1">API key (leave blank to keep)<input type="password" className="h-9 rounded-md border bg-background px-2" value={smsApiKey} onChange={(e) => setSmsApiKey(e.target.value)} placeholder="••••••••" /></label>
              </div>
            </Panel>

            <Panel title="WhatsApp Business" description={config.whatsapp.hasApiKey ? "API key configured" : "No API key saved"}>
              <div className="grid gap-3 p-4 text-sm">
                <label className="flex items-center gap-2 font-semibold">
                  <input type="checkbox" checked={config.whatsapp.enabled} onChange={(e) => setConfig({ ...config, whatsapp: { ...config.whatsapp, enabled: e.target.checked } })} />
                  Enable WhatsApp alerts
                </label>
                <label className="grid gap-1">Provider<input className="h-9 rounded-md border bg-background px-2" value={config.whatsapp.provider} onChange={(e) => setConfig({ ...config, whatsapp: { ...config.whatsapp, provider: e.target.value } })} /></label>
                <label className="grid gap-1">Phone number ID<input className="h-9 rounded-md border bg-background px-2" value={config.whatsapp.phoneNumberId} onChange={(e) => setConfig({ ...config, whatsapp: { ...config.whatsapp, phoneNumberId: e.target.value } })} /></label>
                <label className="grid gap-1">API key (leave blank to keep)<input type="password" className="h-9 rounded-md border bg-background px-2" value={whatsappApiKey} onChange={(e) => setWhatsappApiKey(e.target.value)} placeholder="••••••••" /></label>
              </div>
            </Panel>
          </div>

          <Panel title="Message templates" description="Supported placeholders: {studentName}, {date}, {amount}, {dueDate}, {startDate}, {endDate}, {status}, {examName}.">
            <div className="grid gap-3 p-4 sm:grid-cols-2">
              {[
                ["absentAlert", "Absent alert"],
                ["feeReminder", "Fee due reminder"],
                ["leaveDecision", "Leave decision"],
                ["resultPublished", "Result published"],
              ].map(([key, label]) => (
                <label key={key} className="grid gap-1 text-sm font-semibold">
                  {label}
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={config.templates[key] || ""}
                    onChange={(e) => setConfig({ ...config, templates: { ...config.templates, [key]: e.target.value } })}
                    className="rounded-md border bg-background px-2 py-1.5 font-normal"
                  />
                </label>
              ))}
            </div>
          </Panel>

          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save communication settings"}</Button>
          </div>
        </form>
      )}
    </div>
  );
}
