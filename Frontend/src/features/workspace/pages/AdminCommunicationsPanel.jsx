import { useEffect, useState } from "react";
import {
  fetchCommunicationSettings,
  saveCommunicationSettings,
  sendCommunicationTest,
} from "@/api/adminControls.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill } from "@/components/ui/workspace.jsx";

const DEFAULT_TEMPLATES = {
  absentAlert: "Dear Parent, {studentName} was marked absent on {date}.",
  feeReminder: "Dear Parent, fee payment of {amount} for {studentName} is due on {dueDate}.",
  leaveDecision: "Your leave request ({startDate} to {endDate}) has been {status}.",
  resultPublished: "Exam results for {examName} are now published in the school portal.",
};

const SAMPLE_VARS = {
  studentName: "Aarav Sharma",
  date: "2026-12-28",
  amount: "INR 4,500",
  dueDate: "2027-01-10",
  startDate: "2027-01-04",
  endDate: "2027-01-06",
  status: "approved",
  examName: "Mid-Term Examination 2026",
};

const TEMPLATE_LABELS = [
  ["absentAlert", "Absent alert"],
  ["feeReminder", "Fee due reminder"],
  ["leaveDecision", "Leave decision"],
  ["resultPublished", "Result published"],
];

function renderPreview(template) {
  return String(template || "").replace(/\{(\w+)\}/g, (match, key) =>
    Object.hasOwn(SAMPLE_VARS, key) ? SAMPLE_VARS[key] : match,
  );
}

const inputCls = "h-9 rounded-md border border-input bg-background px-2.5 text-sm outline-none focus-visible:outline-2 focus-visible:outline-ring";

export function AdminCommunicationsPanel({ token }) {
  const [config, setConfig] = useState(null);
  const [smtpPassword, setSmtpPassword] = useState("");
  const [smsApiKey, setSmsApiKey] = useState("");
  const [whatsappApiKey, setWhatsappApiKey] = useState("");
  const [clearFlags, setClearFlags] = useState({ smtp: false, sms: false, whatsapp: false });

  const [testChannel, setTestChannel] = useState("smtp");
  const [testTemplate, setTestTemplate] = useState("absentAlert");
  const [testRecipient, setTestRecipient] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [testError, setTestError] = useState("");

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
        smtp: {
          ...config.smtp,
          ...(smtpPassword ? { password: smtpPassword } : {}),
          ...(clearFlags.smtp ? { clearPassword: true } : {}),
        },
        sms: {
          ...config.sms,
          ...(smsApiKey ? { apiKey: smsApiKey } : {}),
          ...(clearFlags.sms ? { clearApiKey: true } : {}),
        },
        whatsapp: {
          ...config.whatsapp,
          ...(whatsappApiKey ? { apiKey: whatsappApiKey } : {}),
          ...(clearFlags.whatsapp ? { clearApiKey: true } : {}),
        },
      };
      const res = await saveCommunicationSettings(token, payload);
      setConfig(res.communication);
      setSmtpPassword("");
      setSmsApiKey("");
      setWhatsappApiKey("");
      setClearFlags({ smtp: false, sms: false, whatsapp: false });
      setNotice("Communication settings saved. Gateway credentials are encrypted at rest.");
    } catch (err) {
      setError(err.message || "Could not save settings.");
    } finally {
      setSaving(false);
    }
  }

  async function handleTestSend(event) {
    event.preventDefault();
    setTesting(true);
    setTestResult(null);
    setTestError("");
    try {
      const res = await sendCommunicationTest(token, {
        channel: testChannel,
        recipient: testRecipient.trim(),
        templateKey: testTemplate,
      });
      setTestResult(res);
    } catch (err) {
      setTestError(err.message || "Test message failed.");
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Communication settings"
        context="Configure encrypted SMTP, SMS, and WhatsApp gateways, edit templates, and send test notifications"
      />
      {error && <DataState kind="error">{error}</DataState>}
      {notice && (
        <p role="status" className="rounded-md bg-success-surface p-3 text-sm font-medium text-success">
          {notice}
        </p>
      )}
      {loading || !config ? (
        <Panel><DataState kind="loading">Loading communication settings…</DataState></Panel>
      ) : (
        <>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-3">
              <Panel
                title="Email (SMTP)"
                description={config.smtp.hasPassword && !clearFlags.smtp ? "Encrypted password saved" : "No password saved"}
                action={
                  <StatusPill tone={config.smtp.enabled ? "success" : "muted"}>
                    {config.smtp.enabled ? "Enabled" : "Disabled"}
                  </StatusPill>
                }
              >
                <div className="grid gap-3 p-4 text-sm">
                  <label className="flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={config.smtp.enabled}
                      onChange={(e) => setConfig({ ...config, smtp: { ...config.smtp, enabled: e.target.checked } })}
                    />
                    Enable email notifications
                  </label>
                  <label className="grid gap-1">
                    SMTP Host
                    <input
                      className={inputCls}
                      value={config.smtp.host}
                      onChange={(e) => setConfig({ ...config, smtp: { ...config.smtp, host: e.target.value } })}
                      placeholder="smtp.gmail.com"
                    />
                  </label>
                  <label className="grid gap-1">
                    Port
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      className={inputCls}
                      value={config.smtp.port}
                      onChange={(e) => setConfig({ ...config, smtp: { ...config.smtp, port: Number(e.target.value) } })}
                    />
                  </label>
                  <label className="grid gap-1">
                    From name
                    <input
                      className={inputCls}
                      value={config.smtp.fromName || ""}
                      onChange={(e) => setConfig({ ...config, smtp: { ...config.smtp, fromName: e.target.value } })}
                      placeholder="School ERP"
                    />
                  </label>
                  <label className="grid gap-1">
                    From email
                    <input
                      type="email"
                      className={inputCls}
                      value={config.smtp.fromEmail}
                      onChange={(e) => setConfig({ ...config, smtp: { ...config.smtp, fromEmail: e.target.value } })}
                      placeholder="noreply@school.edu"
                    />
                  </label>
                  <label className="grid gap-1">
                    Username
                    <input
                      className={inputCls}
                      value={config.smtp.username || ""}
                      onChange={(e) => setConfig({ ...config, smtp: { ...config.smtp, username: e.target.value } })}
                      placeholder="Defaults to from email"
                    />
                  </label>
                  <label className="grid gap-1">
                    Password / app password (blank keeps saved)
                    <input
                      type="password"
                      className={inputCls}
                      value={smtpPassword}
                      onChange={(e) => {
                        setSmtpPassword(e.target.value);
                        if (e.target.value) setClearFlags((f) => ({ ...f, smtp: false }));
                      }}
                      placeholder="••••••••"
                    />
                  </label>
                  {config.smtp.hasPassword && (
                    <label className="flex items-center gap-2 text-xs text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={clearFlags.smtp}
                        onChange={(e) => setClearFlags((f) => ({ ...f, smtp: e.target.checked }))}
                      />
                      Remove saved SMTP password on save
                    </label>
                  )}
                </div>
              </Panel>

              <Panel
                title="SMS Gateway"
                description={config.sms.hasApiKey && !clearFlags.sms ? "Encrypted API key saved" : "No API key saved"}
                action={
                  <StatusPill tone={config.sms.enabled ? "success" : "muted"}>
                    {config.sms.enabled ? "Enabled" : "Disabled"}
                  </StatusPill>
                }
              >
                <div className="grid gap-3 p-4 text-sm">
                  <label className="flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={config.sms.enabled}
                      onChange={(e) => setConfig({ ...config, sms: { ...config.sms, enabled: e.target.checked } })}
                    />
                    Enable SMS alerts
                  </label>
                  <label className="grid gap-1">
                    Provider
                    <input
                      className={inputCls}
                      value={config.sms.provider}
                      onChange={(e) => setConfig({ ...config, sms: { ...config.sms, provider: e.target.value } })}
                      placeholder="custom"
                    />
                  </label>
                  <label className="grid gap-1">
                    API endpoint URL
                    <input
                      type="url"
                      className={inputCls}
                      value={config.sms.apiUrl || ""}
                      onChange={(e) => setConfig({ ...config, sms: { ...config.sms, apiUrl: e.target.value } })}
                      placeholder="https://api.provider.com/sms/send"
                    />
                  </label>
                  <label className="grid gap-1">
                    Sender ID
                    <input
                      className={inputCls}
                      value={config.sms.senderId}
                      onChange={(e) => setConfig({ ...config, sms: { ...config.sms, senderId: e.target.value } })}
                      placeholder="SCHERP"
                    />
                  </label>
                  <label className="grid gap-1">
                    API key (blank keeps saved)
                    <input
                      type="password"
                      className={inputCls}
                      value={smsApiKey}
                      onChange={(e) => {
                        setSmsApiKey(e.target.value);
                        if (e.target.value) setClearFlags((f) => ({ ...f, sms: false }));
                      }}
                      placeholder="••••••••"
                    />
                  </label>
                  {config.sms.hasApiKey && (
                    <label className="flex items-center gap-2 text-xs text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={clearFlags.sms}
                        onChange={(e) => setClearFlags((f) => ({ ...f, sms: e.target.checked }))}
                      />
                      Remove saved SMS API key on save
                    </label>
                  )}
                </div>
              </Panel>

              <Panel
                title="WhatsApp Business"
                description={config.whatsapp.hasApiKey && !clearFlags.whatsapp ? "Encrypted token saved" : "No token saved"}
                action={
                  <StatusPill tone={config.whatsapp.enabled ? "success" : "muted"}>
                    {config.whatsapp.enabled ? "Enabled" : "Disabled"}
                  </StatusPill>
                }
              >
                <div className="grid gap-3 p-4 text-sm">
                  <label className="flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={config.whatsapp.enabled}
                      onChange={(e) => setConfig({ ...config, whatsapp: { ...config.whatsapp, enabled: e.target.checked } })}
                    />
                    Enable WhatsApp alerts
                  </label>
                  <label className="grid gap-1">
                    Provider
                    <select
                      className={inputCls}
                      value={config.whatsapp.provider}
                      onChange={(e) => setConfig({ ...config, whatsapp: { ...config.whatsapp, provider: e.target.value } })}
                    >
                      <option value="meta">Meta Cloud API (meta)</option>
                      <option value="custom">Custom provider</option>
                    </select>
                  </label>
                  <label className="grid gap-1">
                    Phone number ID
                    <input
                      className={inputCls}
                      value={config.whatsapp.phoneNumberId}
                      onChange={(e) => setConfig({ ...config, whatsapp: { ...config.whatsapp, phoneNumberId: e.target.value } })}
                      placeholder="123456789012345"
                    />
                  </label>
                  <label className="grid gap-1">
                    Access token / API key (blank keeps saved)
                    <input
                      type="password"
                      className={inputCls}
                      value={whatsappApiKey}
                      onChange={(e) => {
                        setWhatsappApiKey(e.target.value);
                        if (e.target.value) setClearFlags((f) => ({ ...f, whatsapp: false }));
                      }}
                      placeholder="••••••••"
                    />
                  </label>
                  {config.whatsapp.hasApiKey && (
                    <label className="flex items-center gap-2 text-xs text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={clearFlags.whatsapp}
                        onChange={(e) => setClearFlags((f) => ({ ...f, whatsapp: e.target.checked }))}
                      />
                      Remove saved WhatsApp token on save
                    </label>
                  )}
                </div>
              </Panel>
            </div>

            <Panel
              title="Message templates"
              description="Placeholders: {studentName}, {date}, {amount}, {dueDate}, {startDate}, {endDate}, {status}, {examName}."
              action={
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setConfig({ ...config, templates: { ...DEFAULT_TEMPLATES } })}
                >
                  Reset defaults
                </Button>
              }
            >
              <div className="grid gap-4 p-4 sm:grid-cols-2">
                {TEMPLATE_LABELS.map(([key, label]) => (
                  <div key={key} className="grid gap-1.5 text-sm">
                    <label className="grid gap-1 font-semibold">
                      {label}
                      <textarea
                        rows={2}
                        maxLength={500}
                        value={config.templates[key] || ""}
                        onChange={(e) => setConfig({ ...config, templates: { ...config.templates, [key]: e.target.value } })}
                        className="rounded-md border border-input bg-background px-2.5 py-1.5 font-normal outline-none focus-visible:outline-2 focus-visible:outline-ring"
                      />
                    </label>
                    <p className="rounded-md bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground">Preview: </span>
                      {renderPreview(config.templates[key] || "")}
                    </p>
                  </div>
                ))}
              </div>
            </Panel>

            <div className="flex justify-end">
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : "Save communication settings"}
              </Button>
            </div>
          </form>

          <Panel
            title="Send test notification"
            description="Uses the last saved gateway settings above. Save changes first before testing."
          >
            <form onSubmit={handleTestSend} className="grid gap-3 p-4 text-sm sm:grid-cols-[11rem_13rem_minmax(0,1fr)_auto] sm:items-end">
              <label className="grid gap-1 font-semibold">
                Channel
                <select
                  className={`${inputCls} font-normal`}
                  value={testChannel}
                  onChange={(e) => {
                    setTestChannel(e.target.value);
                    setTestResult(null);
                    setTestError("");
                  }}
                >
                  <option value="smtp">Email (SMTP)</option>
                  <option value="sms">SMS Gateway</option>
                  <option value="whatsapp">WhatsApp (Meta)</option>
                </select>
              </label>
              <label className="grid gap-1 font-semibold">
                Template
                <select
                  className={`${inputCls} font-normal`}
                  value={testTemplate}
                  onChange={(e) => setTestTemplate(e.target.value)}
                >
                  {TEMPLATE_LABELS.map(([key, label]) => (
                    <option key={key} value={key}>{label}</option>
                  ))}
                  <option value="">Plain test message</option>
                </select>
              </label>
              <label className="grid gap-1 font-semibold">
                {testChannel === "smtp" ? "Recipient email" : "Recipient phone number"}
                <input
                  type={testChannel === "smtp" ? "email" : "tel"}
                  className={`${inputCls} font-normal`}
                  value={testRecipient}
                  onChange={(e) => setTestRecipient(e.target.value)}
                  placeholder={testChannel === "smtp" ? "admin@school.edu" : "919876543210"}
                  required
                />
              </label>
              <Button type="submit" variant="outline" disabled={testing || !testRecipient.trim()}>
                {testing ? "Sending…" : "Send test"}
              </Button>
            </form>
            {testError && (
              <div className="px-4 pb-4">
                <DataState kind="error">{testError}</DataState>
              </div>
            )}
            {testResult && (
              <div className="px-4 pb-4">
                <p role="status" className="rounded-md bg-success-surface p-3 text-sm text-success">
                  <strong>{testResult.detail}</strong> Sent to {testResult.recipient}.
                </p>
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
