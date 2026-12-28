import {
  commitImport,
  getImportTemplateCsv,
  IMPORT_DATASETS,
  previewImport,
} from "../services/bulkImportService.js";

export async function listImportTemplates(_req, res) {
  const templates = Object.values(IMPORT_DATASETS).map((def) => ({
    id: def.id,
    label: def.label,
    requiredHeaders: def.requiredHeaders,
    optionalHeaders: def.optionalHeaders,
  }));
  res.set("Cache-Control", "no-store").json({ templates });
}

export async function downloadImportTemplate(req, res) {
  const dataset = String(req.params.dataset ?? "").trim();
  const csv = getImportTemplateCsv(dataset);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${dataset}-template.csv"`);
  res.status(200).send(csv);
}

export async function previewBulkImport(req, res) {
  const dataset = String(req.params.dataset ?? "").trim();
  const csvText = String(req.body?.csv ?? "");
  const result = previewImport({ dataset, csvText });
  res.status(200).json(result);
}

export async function executeBulkImport(req, res) {
  const dataset = String(req.params.dataset ?? "").trim();
  const csvText = String(req.body?.csv ?? "");
  const result = await commitImport({
    schoolId: req.actor.schoolId,
    actorUserId: req.actor.appUserId,
    dataset,
    csvText,
  });
  res.status(200).json(result);
}
