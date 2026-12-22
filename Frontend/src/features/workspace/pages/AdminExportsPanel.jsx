import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { downloadExportDataset, fetchExportSummary } from "@/api/adminControls.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";

export function AdminExportsPanel({ token }) {
  const [datasets, setDatasets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetchExportSummary(token, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setDatasets(res.datasets ?? []);
          setError("");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || "Could not load export summary.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token]);

  async function handleExport(dataset, format) {
    const key = `${dataset}:${format}`;
    setBusyKey(key);
    setError("");
    setNotice("");
    try {
      const blob = await downloadExportDataset(token, dataset, format);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${dataset}-${new Date().toISOString().slice(0, 10)}.${format}`;
      link.click();
      URL.revokeObjectURL(url);
      setNotice(`Exported ${dataset} as ${format.toUpperCase()}.`);
    } catch (err) {
      setError(err.message || "Export failed.");
    } finally {
      setBusyKey("");
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Data export & backup center"
        context="Download scoped CSV or JSON backups of your school records"
      />
      {error && <DataState kind="error">{error}</DataState>}
      {notice && <p role="status" className="rounded-md bg-success-surface p-3 text-sm text-success">{notice}</p>}
      <Panel title="Available datasets" description="Every export is recorded in the school audit log.">
        {loading ? (
          <DataState kind="loading">Loading dataset counts…</DataState>
        ) : (
          <WorkspaceTable
            caption="Exportable school datasets"
            columns={[{ label: "Dataset" }, { label: "Records", numeric: true }, { label: "Download" }]}
            empty="No datasets available."
          >
            {datasets.map((ds) => (
              <tr key={ds.id}>
                <td className="font-semibold">{ds.label}</td>
                <td className="text-right tabular-nums">{ds.count.toLocaleString("en-IN")}</td>
                <td>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={Boolean(busyKey)}
                      onClick={() => handleExport(ds.id, "csv")}
                    >
                      <Download size={13} /> {busyKey === `${ds.id}:csv` ? "Exporting…" : "CSV"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={Boolean(busyKey)}
                      onClick={() => handleExport(ds.id, "json")}
                    >
                      <Download size={13} /> {busyKey === `${ds.id}:json` ? "Exporting…" : "JSON"}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </WorkspaceTable>
        )}
      </Panel>
    </div>
  );
}
