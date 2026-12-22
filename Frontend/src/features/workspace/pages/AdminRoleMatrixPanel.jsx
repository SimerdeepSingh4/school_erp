import { useEffect, useState } from "react";
import { fetchRolePermissions, saveRolePermissions } from "@/api/adminControls.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel } from "@/components/ui/workspace.jsx";

export function AdminRoleMatrixPanel({ token }) {
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [matrix, setMatrix] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetchRolePermissions(token, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setRoles(res.roles ?? []);
          setPermissions(res.permissions ?? []);
          setMatrix(res.matrix ?? {});
          setError("");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || "Could not load role permissions.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token]);

  function togglePermission(role, key) {
    setMatrix((prev) => {
      const current = new Set(prev[role] || []);
      if (current.has(key)) current.delete(key);
      else current.add(key);
      return { ...prev, [role]: [...current] };
    });
  }

  async function handleSave() {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const res = await saveRolePermissions(token, matrix);
      setMatrix(res.matrix ?? matrix);
      setNotice("Role permission matrix saved.");
    } catch (err) {
      setError(err.message || "Could not save role matrix.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Role permission matrix"
        context="Configure module capabilities for each school role"
      />
      {error && <DataState kind="error">{error}</DataState>}
      {notice && <p role="status" className="rounded-md bg-success-surface p-3 text-sm text-success">{notice}</p>}
      <Panel
        title="Permissions by role"
        description="Admin retains full system access. Changes are logged in the audit history."
        action={
          <Button type="button" size="sm" disabled={saving || loading} onClick={handleSave}>
            {saving ? "Saving…" : "Save matrix"}
          </Button>
        }
      >
        {loading ? (
          <DataState kind="loading">Loading role matrix…</DataState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="p-3">Permission</th>
                  {roles.map((role) => (
                    <th key={role} className="p-3 text-center capitalize">{role}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {permissions.map((perm) => (
                  <tr key={perm.key} className="hover:bg-muted/20">
                    <td className="p-3 font-medium">{perm.label}</td>
                    {roles.map((role) => {
                      const checked = (matrix[role] || []).includes(perm.key);
                      return (
                        <td key={`${role}-${perm.key}`} className="p-3 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePermission(role, perm.key)}
                            aria-label={`${role}: ${perm.label}`}
                            className="size-4 accent-primary"
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
