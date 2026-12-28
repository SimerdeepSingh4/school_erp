import { useEffect, useState } from "react";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import {
  commitBulkImport,
  downloadExportDataset,
  downloadImportTemplate,
  fetchExportSummary,
  fetchImportTemplates,
  previewBulkImport,
} from "@/api/adminControls.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

const inputCls = "h-9 rounded-md border border-input bg-background px-2.5 text-sm outline-none focus-visible:outline-2 focus-visible:outline-ring";

export function AdminExportsPanel({ token }) {
  const [datasets, setDatasets] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Import wizard state
  const [importDataset, setImportDataset] = useState("students");
  const [importFileName, setImportFileName] = useState("");
  const [csvText, setCsvText] = useState("");
  const [preview, setPreview] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const [importBusy, setImportBusy] = useState("");
  const [importError, setImportError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetchExportSummary(token, controller.signal),
      fetchImportTemplates(token, controller.signal),
    ])
      .then(([expRes, tplRes]) => {
        if (!controller.signal.aborted) {
          setDatasets(expRes.datasets ?? []);
          const list = tplRes.templates ?? [];
          setTemplates(list);
          if (list.length) setImportDataset(list[0].id);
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

  async function handleDownloadTemplate() {
    setImportError("");
    try {
      const blob = await downloadImportTemplate(token, importDataset);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${importDataset}-template.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setImportError(err.message || "Could not download template.");
    }
  }

  function handleFileUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result ?? ""));
      setPreview(null);
      setImportResult(null);
      setImportError("");
    };
    reader.readAsText(file);
  }

  async function handlePreview() {
    setImportBusy("preview");
    setImportError("");
    setImportResult(null);
    try {
      const res = await previewBulkImport(token, importDataset, csvText);
      setPreview(res);
    } catch (err) {
      setPreview(null);
      setImportError(err.message || "Could not validate CSV.");
    } finally {
      setImportBusy("");
    }
  }

  async function handleCommit() {
    setImportBusy("commit");
    setImportError("");
    try {
      const res = await commitBulkImport(token, importDataset, csvText);
      setImportResult(res);
      setPreview(null);
      const expRes = await fetchExportSummary(token);
      setDatasets(expRes.datasets ?? []);
    } catch (err) {
      setImportError(err.message || "Import failed.");
    } finally {
      setImportBusy("");
    }
  }

  const activeTemplate = templates.find((t) => t.id === importDataset);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Data export, import & backup center"
        context="Download CSV/JSON backups or onboard records in bulk with row-level validation"
      />
      {error && <DataState kind="error">{error}</DataState>}
      {notice && <p role="status" className="rounded-md bg-success-surface p-3 text-sm text-success">{notice}</p>}

      <Panel title="Available exports" description="Every export is recorded in the school audit log.">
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

      <Panel
        title="Bulk CSV import wizard"
        description="Download a template, upload or paste CSV rows, preview validation errors, and commit valid records."
        action={
          <Button type="button" size="sm" variant="outline" onClick={handleDownloadTemplate} disabled={!templates.length}>
            <FileSpreadsheet size={14} /> Download template
          </Button>
        }
      >
        <div className="space-y-4 p-4 text-sm">
          <div className="grid gap-3 sm:grid-cols-[14rem_minmax(0,1fr)] sm:items-end">
            <label className="grid gap-1.5 font-semibold">
              Import dataset
              <select
                className={`${inputCls} font-normal`}
                value={importDataset}
                onChange={(e) => {
                  setImportDataset(e.target.value);
                  setImportFileName("");
                  setCsvText("");
                  setPreview(null);
                  setImportResult(null);
                  setImportError("");
                }}
              >
                {templates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>{tpl.label}</option>
                ))}
              </select>
            </label>
            <div className="grid gap-1.5">
              <span className="font-semibold">Upload CSV file</span>
              <label className="flex h-9 cursor-pointer items-center justify-between gap-3 rounded-md border border-input bg-background px-3 text-xs transition-colors hover:bg-muted">
                <span className="truncate text-muted-foreground">
                  {importFileName ? (
                    <strong className="font-medium text-foreground">{importFileName}</strong>
                  ) : (
                    "Choose a .csv file to upload…"
                  )}
                </span>
                <span className="shrink-0 rounded border border-border bg-muted px-2 py-0.5 font-semibold text-foreground">
                  Browse
                </span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileUpload}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {activeTemplate && (
            <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
              <strong className="text-foreground">Required columns:</strong> {activeTemplate.requiredHeaders.join(", ")}
              {activeTemplate.optionalHeaders.length > 0 && (
                <> · <strong className="text-foreground">Optional:</strong> {activeTemplate.optionalHeaders.join(", ")}</>
              )}
            </p>
          )}

          <label className="grid gap-1 font-semibold">
            CSV content
            <textarea
              rows={6}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value);
                setPreview(null);
                setImportResult(null);
              }}
              placeholder="Paste CSV rows here or upload a .csv file above…"
              className="rounded-md border border-input bg-background p-2.5 font-mono text-xs font-normal outline-none focus-visible:outline-2 focus-visible:outline-ring"
            />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" disabled={Boolean(importBusy) || !csvText.trim()} onClick={handlePreview}>
              {importBusy === "preview" ? "Validating…" : "Validate & preview"}
            </Button>
            {preview && preview.validCount > 0 && (
              <Button type="button" disabled={Boolean(importBusy)} onClick={handleCommit}>
                <Upload size={14} /> {importBusy === "commit" ? "Importing…" : `Import ${preview.validCount} valid ${preview.validCount === 1 ? "row" : "rows"}`}
              </Button>
            )}
          </div>

          {importError && <DataState kind="error">{importError}</DataState>}

          {importResult && (
            <div role="status" className="rounded-md bg-success-surface p-3 text-sm text-success">
              <strong>Import complete:</strong> {importResult.importedCount} imported, {importResult.skippedCount} skipped, {importResult.errorCount} validation/duplicate issues.
            </div>
          )}

          {preview && (
            <div className="space-y-3 border-t border-border pt-3">
              <div className="flex flex-wrap gap-2">
                <StatusPill tone="info">{preview.totalRows} total rows</StatusPill>
                <StatusPill tone="success">{preview.validCount} valid</StatusPill>
                <StatusPill tone={preview.errorCount > 0 ? "error" : "muted"}>{preview.errorCount} errors</StatusPill>
              </div>
              {preview.sample?.length > 0 && (() => {
                const columns = Object.keys(preview.sample[0]);
                return (
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-muted-foreground">
                      Preview of valid rows (showing {preview.sample.length} of {preview.validCount})
                    </p>
                    <WorkspaceTable
                      caption="Parsed valid CSV rows preview"
                      columns={columns.map((col) => ({ label: col }))}
                      empty="No valid rows."
                    >
                      {preview.sample.map((row, rowIdx) => (
                        <tr key={rowIdx}>
                          {columns.map((col) => (
                            <td key={col} className="whitespace-nowrap text-xs">
                              {row[col] == null || row[col] === "" ? "—" : String(row[col])}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </WorkspaceTable>
                  </div>
                );
              })()}
              {preview.errors.length > 0 && (
                <WorkspaceTable
                  caption="Row-level validation errors"
                  columns={[{ label: "Row", numeric: true }, { label: "Field" }, { label: "Issue" }]}
                  empty="No errors."
                >
                  {preview.errors.map((err, idx) => (
                    <tr key={`${err.row}-${err.field}-${idx}`}>
                      <td className="text-right tabular-nums">{err.row}</td>
                      <td className="font-mono text-xs">{err.field}</td>
                      <td className="text-destructive">{err.message}</td>
                    </tr>
                  ))}
                </WorkspaceTable>
              )}
            </div>
          )}

          {importResult?.errors?.length > 0 && (
            <WorkspaceTable
              caption="Skipped / error rows"
              columns={[{ label: "Row", numeric: true }, { label: "Field" }, { label: "Reason" }]}
              empty="No skipped rows."
            >
              {importResult.errors.map((err, idx) => (
                <tr key={`${err.row}-${err.field}-${idx}`}>
                  <td className="text-right tabular-nums">{err.row}</td>
                  <td className="font-mono text-xs">{err.field}</td>
                  <td className="text-warning">{err.message}</td>
                </tr>
              ))}
            </WorkspaceTable>
          )}
        </div>
      </Panel>
    </div>
  );
}
