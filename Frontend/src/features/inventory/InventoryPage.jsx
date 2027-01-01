import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Boxes, Building2, CheckCircle2, ClipboardList, Download, IndianRupee, PackageCheck, PackageX, QrCode, Search, ShieldAlert, ShoppingCart, Wrench } from "lucide-react";
import {
  approveDamageReport,
  approvePurchase,
  approveStockAudit,
  approveStockRequest,
  assignAsset,
  createAsset,
  createDamageReport,
  createInventoryCategory,
  createInventoryItem,
  createMaintenance,
  createPurchase,
  createStockAudit,
  createStockMovement,
  createStockRequest,
  createSupplier,
  downloadInventoryReportPdf,
  fetchAssets,
  fetchDamageReports,
  fetchDistributions,
  fetchInventoryCategories,
  fetchInventoryDashboard,
  fetchInventoryItems,
  fetchInventoryReports,
  fetchMaintenance,
  fetchPurchases,
  fetchStockAudits,
  fetchStockMovements,
  fetchStockRequests,
  fetchSuppliers,
  issueStockRequest,
  lookupInventoryCode,
  receivePurchase,
  rejectPurchase,
  returnAsset,
  updateInventoryCategory,
  updateMaintenance,
} from "@/api/inventory.api.js";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { DataState, KpiTile, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

function formatInr(amount) {
  return `₹${Number(amount ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function toneForStatus(status) {
  if (["approved", "received", "issued", "available", "completed"].includes(status)) return "success";
  if (["rejected", "cancelled", "damaged", "lost", "disposed", "not_repairable"].includes(status)) return "error";
  if (["assigned", "partially_received", "partially_approved", "in_progress"].includes(status)) return "info";
  return "warning";
}

function downloadCsv(filename, headers, rows) {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = "\uFEFF" + [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const INVENTORY_REPORT_TYPES = [
  { id: "current_stock", label: "Current Stock Report" },
  { id: "category", label: "Category-wise Inventory Report" },
  { id: "low_stock", label: "Low Stock Report" },
  { id: "out_of_stock", label: "Out of Stock Report" },
  { id: "stock_in", label: "Stock In Report" },
  { id: "stock_out", label: "Stock Out Report" },
  { id: "movements", label: "Stock Movement History" },
  { id: "purchases", label: "Purchase Report" },
  { id: "supplier_purchases", label: "Supplier-wise Purchase Report" },
  { id: "distributions", label: "Department-wise Distribution Report" },
  { id: "assets", label: "Fixed Asset Register" },
  { id: "asset_assignments", label: "Asset Assignment Report" },
  { id: "asset_returns", label: "Asset Return Report" },
  { id: "maintenance", label: "Maintenance Report" },
  { id: "damage", label: "Damage & Loss Report" },
  { id: "audits", label: "Stock Verification Report" },
  { id: "expiry", label: "Expiry Report" },
  { id: "valuation", label: "Inventory Valuation Report" },
];

const UNITS = ["Pieces", "Boxes", "Packets", "Sets", "Kilograms", "Litres", "Metres", "Reams", "Units"];

export function InventoryPage({ token, permissions = [] }) {
  const has = (permission) => permissions.includes(permission);
  const isAdmin = has("school.admin.manage");
  const isPrincipal = has("principal.overview");
  const isAccounts = has("finance.post") || has("fees.manage");
  const isManager = isAdmin || isPrincipal || isAccounts;
  const canApprove = isAdmin || isPrincipal;

  const [tab, setTab] = useState("dashboard");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");

  // Lookup
  const [scanCode, setScanCode] = useState("");
  const [lookupResult, setLookupResult] = useState(null);

  // Item form
  const [itemSearch, setItemSearch] = useState("");
  const [itemName, setItemName] = useState("");
  const [itemCatId, setItemCatId] = useState("");
  const [itemUnit, setItemUnit] = useState("Pieces");
  const [itemOpening, setItemOpening] = useState("0");
  const [itemMin, setItemMin] = useState("5");
  const [itemPrice, setItemPrice] = useState("0");
  const [itemLoc, setItemLoc] = useState("");

  // Supplier form
  const [supName, setSupName] = useState("");
  const [supPhone, setSupPhone] = useState("");
  const [supGst, setSupGst] = useState("");

  // Purchase form
  const [poSupId, setPoSupId] = useState("");
  const [poItemId, setPoItemId] = useState("");
  const [poQty, setPoQty] = useState("10");
  const [poPrice, setPoPrice] = useState("100");
  const [poInvoice, setPoInvoice] = useState("");

  // Stock Movement form
  const [movItemId, setMovItemId] = useState("");
  const [movType, setMovType] = useState("stock_out");
  const [movQty, setMovQty] = useState("1");
  const [movDest, setMovDest] = useState("");
  const [movReason, setMovReason] = useState("");

  // Stock Request form
  const [reqItemId, setReqItemId] = useState("");
  const [reqQty, setReqQty] = useState("1");
  const [reqDept, setReqDept] = useState("");
  const [reqPurpose, setReqPurpose] = useState("");

  // Asset & Assignment form
  const [assetName, setAssetName] = useState("");
  const [assetCatId, setAssetCatId] = useState("");
  const [assetSerial, setAssetSerial] = useState("");
  const [assetCost, setAssetCost] = useState("0");
  const [assetLoc, setAssetLoc] = useState("");
  const [assignTargetId, setAssignTargetId] = useState("");
  const [assignStaffId, setAssignStaffId] = useState("");

  // Maintenance & Damage
  const [maintAssetId, setMaintAssetId] = useState("");
  const [maintDesc, setMaintDesc] = useState("");
  const [maintCost, setMaintCost] = useState("0");
  const [dmgItemId, setDmgItemId] = useState("");
  const [dmgType, setDmgType] = useState("damaged");
  const [dmgQty, setDmgQty] = useState("1");
  const [dmgDesc, setDmgDesc] = useState("");

  // Audit & Category & Reports
  const [auditItemId, setAuditItemId] = useState("");
  const [auditPhysical, setAuditPhysical] = useState("0");
  const [catName, setCatName] = useState("");
  const [catType, setCatType] = useState("consumable");
  const [reportType, setReportType] = useState("current_stock");

  const dashQuery = useQuery({
    queryKey: ["inventory-dashboard", token],
    enabled: Boolean(token),
    queryFn: ({ signal }) => fetchInventoryDashboard(token, signal),
  });
  const catsQuery = useQuery({
    queryKey: ["inventory-categories", token],
    enabled: Boolean(token),
    queryFn: ({ signal }) => fetchInventoryCategories(token, signal),
  });
  const itemsQuery = useQuery({
    queryKey: ["inventory-items", token, itemSearch],
    enabled: Boolean(token),
    queryFn: ({ signal }) => fetchInventoryItems(token, itemSearch.trim(), signal),
  });
  const suppliersQuery = useQuery({
    queryKey: ["inventory-suppliers", token],
    enabled: Boolean(token && isManager),
    queryFn: ({ signal }) => fetchSuppliers(token, signal),
  });
  const purchasesQuery = useQuery({
    queryKey: ["inventory-purchases", token],
    enabled: Boolean(token && isManager && tab === "purchases"),
    queryFn: ({ signal }) => fetchPurchases(token, signal),
  });
  const movementsQuery = useQuery({
    queryKey: ["inventory-movements", token],
    enabled: Boolean(token && isManager && tab === "movements"),
    queryFn: ({ signal }) => fetchStockMovements(token, signal),
  });
  const requestsQuery = useQuery({
    queryKey: ["inventory-requests", token],
    enabled: Boolean(token && tab === "requests"),
    queryFn: ({ signal }) => fetchStockRequests(token, signal),
  });
  const distQuery = useQuery({
    queryKey: ["inventory-distributions", token],
    enabled: Boolean(token && isManager && tab === "distributions"),
    queryFn: ({ signal }) => fetchDistributions(token, signal),
  });
  const assetsQuery = useQuery({
    queryKey: ["inventory-assets", token],
    enabled: Boolean(token && (tab === "assets" || tab === "maintenance")),
    queryFn: ({ signal }) => fetchAssets(token, signal),
  });
  const maintQuery = useQuery({
    queryKey: ["inventory-maintenance", token],
    enabled: Boolean(token && tab === "maintenance"),
    queryFn: ({ signal }) => fetchMaintenance(token, signal),
  });
  const damageQuery = useQuery({
    queryKey: ["inventory-damage", token],
    enabled: Boolean(token && isManager && tab === "damage"),
    queryFn: ({ signal }) => fetchDamageReports(token, signal),
  });
  const auditQuery = useQuery({
    queryKey: ["inventory-audits", token],
    enabled: Boolean(token && isManager && tab === "audits"),
    queryFn: ({ signal }) => fetchStockAudits(token, signal),
  });
  const reportsQuery = useQuery({
    queryKey: ["inventory-reports", token, reportType],
    enabled: Boolean(token && isManager && tab === "reports"),
    queryFn: ({ signal }) => fetchInventoryReports(token, reportType, signal),
  });

  const categories = useMemo(() => catsQuery.data?.categories ?? [], [catsQuery.data]);
  const items = useMemo(() => itemsQuery.data?.items ?? [], [itemsQuery.data]);
  const suppliers = useMemo(() => suppliersQuery.data?.suppliers ?? [], [suppliersQuery.data]);
  const staff = useMemo(() => dashQuery.data?.staff ?? [], [dashQuery.data]);
  const summary = dashQuery.data?.summary ?? {};
  const alerts = dashQuery.data?.alerts ?? {};
  const charts = dashQuery.data?.charts ?? {};

  async function runAction(id, fn, msg, refetchList = []) {
    setError("");
    setNotice("");
    setBusyId(id);
    try {
      await fn();
      if (msg) setNotice(msg);
      await Promise.all([dashQuery.refetch(), ...refetchList.map((q) => q.refetch())]);
    } catch (err) {
      setError(err.message || "Operation failed.");
    } finally {
      setBusyId("");
    }
  }

  async function handleLookup(e) {
    e.preventDefault();
    setError("");
    setLookupResult(null);
    if (!scanCode.trim()) return;
    try {
      const res = await lookupInventoryCode(token, scanCode.trim());
      setLookupResult(res);
    } catch (err) {
      setError(err.message || "Code not found.");
    }
  }

  const allTabs = [
    { id: "dashboard", label: "Dashboard", show: true },
    { id: "items", label: "Inventory Items", show: true },
    { id: "requests", label: "Stock Requests", show: true },
    { id: "assets", label: isManager ? "Asset Register" : "My Assigned Assets", show: true },
    { id: "purchases", label: "Purchases", show: isManager },
    { id: "suppliers", label: "Suppliers", show: isManager },
    { id: "movements", label: "Stock In/Out", show: isManager },
    { id: "distributions", label: "Distributions", show: isManager },
    { id: "maintenance", label: "Maintenance", show: true },
    { id: "damage", label: "Damage & Loss", show: isManager },
    { id: "audits", label: "Stock Audit", show: isManager },
    { id: "categories", label: "Categories", show: isManager },
    { id: "reports", label: "Reports", show: isManager },
  ].filter((t) => t.show);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Inventory & Asset Management"
        context="School store, fixed assets & stock control"
        description="Track consumables, purchases, suppliers, stock movements, asset assignments, maintenance, and audits."
      />

      <div className="sticky top-28 z-10 -mx-4 flex flex-wrap gap-1.5 border-b border-border bg-card px-4 py-2 md:top-[3.75rem] lg:-mx-6 lg:px-6" role="tablist" aria-label="Inventory sections">
        {allTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => { setTab(t.id); setError(""); setNotice(""); }}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === t.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="rounded-lg bg-error-surface p-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-success-surface p-3 text-sm text-success">{notice}</p>}

      {/* DASHBOARD */}
      {tab === "dashboard" && (
        dashQuery.isPending ? <DataState kind="loading">Loading inventory dashboard…</DataState> : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {[
                { label: "Inventory Items", value: summary.totalItems ?? 0, icon: Boxes, tone: "indigo" },
                { label: "Available Stock", value: summary.totalAvailableStock ?? 0, icon: PackageCheck, tone: "emerald" },
                { label: "Total Stock Value", value: formatInr(summary.totalStockValue), icon: IndianRupee, tone: "amber" },
                { label: "Fixed Assets", value: summary.totalFixedAssets ?? 0, icon: Building2, tone: "indigo" },
                { label: "Low Stock Alerts", value: summary.lowStockCount ?? 0, icon: AlertTriangle, tone: "amber" },
                { label: "Out of Stock", value: summary.outOfStockCount ?? 0, icon: PackageX, tone: "danger" },
                { label: "Pending Purchases", value: summary.pendingPurchases ?? 0, icon: ShoppingCart, tone: "amber" },
                { label: "Pending Requests", value: summary.pendingRequests ?? 0, icon: ClipboardList, tone: "indigo" },
                { label: "Under Maintenance", value: summary.underMaintenance ?? 0, icon: Wrench, tone: "navy" },
                { label: "Damaged / Lost", value: summary.damagedOrLost ?? 0, icon: ShieldAlert, tone: "danger" },
              ].map((card) => (
                <KpiTile key={card.label} label={card.label} value={card.value} icon={card.icon} tone={card.tone} />
              ))}
            </div>

            <Panel title="Barcode / QR Code Quick Lookup" description="Scan or enter SKU, Barcode, or Asset ID">
              <form onSubmit={handleLookup} className="flex flex-wrap gap-2 p-4">
                <input
                  type="text"
                  value={scanCode}
                  onChange={(e) => setScanCode(e.target.value)}
                  placeholder="Enter SKU, Barcode, or Asset Code (e.g. SKU-1, AST-1)…"
                  className="h-10 min-w-64 flex-1 rounded-md border bg-background px-3 text-sm"
                />
                <Button type="submit" size="sm"><QrCode size={14} /> Lookup</Button>
              </form>
              {lookupResult && (
                <div className="border-t p-4 text-sm">
                  {lookupResult.item && (
                    <div><strong>Item:</strong> {lookupResult.item.name} ({lookupResult.item.sku}) · Stock: {lookupResult.item.currentQuantity} {lookupResult.item.unit}</div>
                  )}
                  {lookupResult.asset && (
                    <div><strong>Asset:</strong> {lookupResult.asset.name} ({lookupResult.asset.assetCode}) · Status: {lookupResult.asset.status}</div>
                  )}
                </div>
              )}
            </Panel>

            {(alerts.lowStockItems?.length > 0 || alerts.outOfStockItems?.length > 0) && (
              <Panel title="Low Stock & Out-of-Stock Alerts">
                <div className="divide-y divide-border p-4 text-sm">
                  {[...(alerts.outOfStockItems ?? []), ...(alerts.lowStockItems ?? [])].map((item) => (
                    <div key={item.id} className="flex items-center justify-between py-2">
                      <span className="flex items-center gap-2 font-medium">
                        <AlertTriangle size={14} className="text-warning" />
                        {item.name} ({item.sku})
                      </span>
                      <StatusPill tone={item.currentQuantity <= 0 ? "error" : "warning"}>
                        {item.currentQuantity} / min {item.minStockLevel} {item.unit}
                      </StatusPill>
                    </div>
                  ))}
                </div>
              </Panel>
            )}

            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="Category-wise Stock Distribution">
                <div className="space-y-2 p-4 text-xs">
                  {(charts.categoryDistribution ?? []).slice(0, 8).map((c) => (
                    <div key={c.name} className="flex justify-between border-b pb-1">
                      <span>{c.name}</span>
                      <strong className="tabular-nums">{c.qty}</strong>
                    </div>
                  ))}
                </div>
              </Panel>
              <Panel title="Asset Condition Summary">
                <div className="space-y-2 p-4 text-xs">
                  {(charts.assetConditionSummary ?? []).map((c) => (
                    <div key={c.condition} className="flex justify-between border-b pb-1 capitalize">
                      <span>{c.condition.replace("_", " ")}</span>
                      <strong className="tabular-nums">{c.count}</strong>
                    </div>
                  ))}
                </div>
              </Panel>
            </div>
          </div>
        )
      )}

      {/* INVENTORY ITEMS */}
      {tab === "items" && (
        <div className="space-y-4">
          {isAdmin && (
            <Panel title="Add Inventory Item">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runAction("item", () => createInventoryItem(token, {
                    name: itemName.trim(),
                    categoryId: itemCatId || categories[0]?.id,
                    unit: itemUnit,
                    openingStock: Number(itemOpening || 0),
                    minStockLevel: Number(itemMin || 5),
                    unitPrice: Number(itemPrice || 0),
                    storageLocation: itemLoc.trim(),
                  }), "Inventory item added.", [itemsQuery]);
                  setItemName("");
                }}
                className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4"
              >
                <input required placeholder="Item name" value={itemName} onChange={(e) => setItemName(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
                <select value={itemCatId || categories[0]?.id || ""} onChange={(e) => setItemCatId(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <select value={itemUnit} onChange={(e) => setItemUnit(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                  {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
                <input type="number" min="0" placeholder="Opening stock" value={itemOpening} onChange={(e) => setItemOpening(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
                <input type="number" min="0" placeholder="Min stock alert" value={itemMin} onChange={(e) => setItemMin(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
                <input type="number" min="0" step="0.01" placeholder="Unit price" value={itemPrice} onChange={(e) => setItemPrice(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
                <input placeholder="Storage location / Rack" value={itemLoc} onChange={(e) => setItemLoc(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
                <Button type="submit" size="sm" disabled={busyId === "item"}>Add Item</Button>
              </form>
            </Panel>
          )}
          <Panel
            title="Inventory Items"
            action={
              <div className="flex flex-wrap items-center gap-2">
                <span className="relative flex items-center">
                  <Search size={14} className="pointer-events-none absolute left-2.5 text-muted-foreground" />
                  <input type="search" value={itemSearch} onChange={(e) => setItemSearch(e.target.value)} placeholder="Search SKU or name…" className="h-8 rounded-md border bg-background pl-8 pr-2 text-xs" />
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    downloadCsv(
                      "inventory-items.csv",
                      ["SKU", "Barcode", "Item Name", "Category", "Type", "Available Qty", "Unit", "Min Stock", "Unit Price", "Stock Value", "Location"],
                      items.map((i) => [i.sku, i.barcode, i.name, i.categoryName, i.itemType, i.currentQuantity, i.unit, i.minStockLevel, i.unitPrice, (i.currentQuantity || 0) * (i.unitPrice || 0), i.storageLocation]),
                    )
                  }
                >
                  <Download size={13} /> Excel
                </Button>
              </div>
            }
          >
            <WorkspaceTable
              caption="Inventory items"
              columns={[{ label: "SKU" }, { label: "Item" }, { label: "Category" }, { label: "Available", numeric: true }, { label: "Min", numeric: true }, { label: "Unit Price", numeric: true }, { label: "Location" }]}
              empty="No inventory items found."
            >
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="tabular-nums text-xs">{item.sku}</td>
                  <td className="font-semibold">{item.name}</td>
                  <td className="text-xs">{item.categoryName}</td>
                  <td className="text-right tabular-nums">
                    <StatusPill tone={item.currentQuantity <= 0 ? "error" : item.currentQuantity <= item.minStockLevel ? "warning" : "success"}>
                      {item.currentQuantity} {item.unit}
                    </StatusPill>
                  </td>
                  <td className="text-right tabular-nums text-xs">{item.minStockLevel}</td>
                  <td className="text-right tabular-nums">{formatInr(item.unitPrice)}</td>
                  <td className="text-xs">{item.storageLocation || "—"}</td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}

      {/* STOCK REQUESTS */}
      {tab === "requests" && (
        <div className="grid gap-4 lg:grid-cols-[0.9fr_1.5fr]">
          <Panel title="Request Inventory Item">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction("req", () => createStockRequest(token, {
                  itemId: reqItemId || items[0]?.id,
                  requestedQty: Number(reqQty),
                  department: reqDept.trim(),
                  purpose: reqPurpose.trim(),
                }), "Stock request submitted.", [requestsQuery]);
                setReqPurpose("");
              }}
              className="space-y-3 p-4"
            >
              <select required value={reqItemId || items[0]?.id || ""} onChange={(e) => setReqItemId(e.target.value)} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                {items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.currentQuantity} {i.unit})</option>)}
              </select>
              <input type="number" required min="1" value={reqQty} onChange={(e) => setReqQty(e.target.value)} placeholder="Quantity" className="h-9 w-full rounded-md border bg-background px-2 text-sm" />
              <input value={reqDept} onChange={(e) => setReqDept(e.target.value)} placeholder="Department / Class" className="h-9 w-full rounded-md border bg-background px-2 text-sm" />
              <textarea required rows={2} value={reqPurpose} onChange={(e) => setReqPurpose(e.target.value)} placeholder="Purpose" className="w-full rounded-md border bg-background p-2 text-sm" />
              <Button type="submit" size="sm" disabled={busyId === "req" || !items.length}>Submit Request</Button>
            </form>
          </Panel>

          <Panel
            title="Stock Requests"
            action={
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  downloadCsv(
                    "stock-requests.csv",
                    ["ID", "Requester", "Department", "Item", "Requested Qty", "Approved Qty", "Issued Qty", "Required Date", "Purpose", "Status"],
                    (requestsQuery.data?.requests ?? []).map((r) => [r.id, r.requestedByName, r.department, r.itemName, r.requestedQty, r.approvedQty, r.issuedQty, r.requiredDate, r.purpose, r.status]),
                  )
                }
              >
                <Download size={13} /> Excel
              </Button>
            }
          >
            <WorkspaceTable
              caption="Stock requests"
              columns={[{ label: "Requester" }, { label: "Item" }, { label: "Qty", numeric: true }, { label: "Status" }, { label: "Actions" }]}
              empty="No stock requests."
            >
              {(requestsQuery.data?.requests ?? []).map((r) => (
                <tr key={r.id}>
                  <td><div className="font-semibold text-xs">{r.requestedByName}</div><div className="text-[11px] text-muted-foreground">{r.department}</div></td>
                  <td className="text-xs">{r.itemName}</td>
                  <td className="text-right tabular-nums">{r.requestedQty}</td>
                  <td><StatusPill tone={toneForStatus(r.status)}>{r.status.replace("_", " ")}</StatusPill></td>
                  <td>
                    <div className="flex gap-1">
                      {canApprove && r.status === "pending" && (
                        <Button type="button" size="sm" onClick={() => runAction(r.id, () => approveStockRequest(token, r.id), "Request approved.", [requestsQuery])}>Approve</Button>
                      )}
                      {isAdmin && ["approved", "partially_approved"].includes(r.status) && (
                        <Button type="button" size="sm" onClick={() => runAction(r.id, () => issueStockRequest(token, r.id), "Items issued & stock updated.", [requestsQuery, itemsQuery])}>Issue</Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}

      {/* PURCHASES */}
      {tab === "purchases" && (
        <div className="space-y-4">
          <Panel title="Create Purchase Order">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction("po", () => createPurchase(token, {
                  supplierId: poSupId || suppliers[0]?.id,
                  invoiceNumber: poInvoice.trim(),
                  items: [{ itemId: poItemId || items[0]?.id, orderedQty: Number(poQty), unitPrice: Number(poPrice) }],
                }), "Purchase order submitted for approval.", [purchasesQuery]);
              }}
              className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5"
            >
              <select required value={poSupId || suppliers[0]?.id || ""} onChange={(e) => setPoSupId(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select required value={poItemId || items[0]?.id || ""} onChange={(e) => setPoItemId(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
              <input type="number" required min="1" value={poQty} onChange={(e) => setPoQty(e.target.value)} placeholder="Qty" className="h-9 rounded-md border bg-background px-2 text-sm" />
              <input type="number" required min="0" step="0.01" value={poPrice} onChange={(e) => setPoPrice(e.target.value)} placeholder="Unit Price" className="h-9 rounded-md border bg-background px-2 text-sm" />
              <div className="flex gap-2">
                <input value={poInvoice} onChange={(e) => setPoInvoice(e.target.value)} placeholder="Invoice #" className="h-9 w-full rounded-md border bg-background px-2 text-sm" />
                <Button type="submit" size="sm" disabled={!suppliers.length || !items.length}>Create PO</Button>
              </div>
            </form>
          </Panel>

          <Panel
            title="Purchase Orders"
            action={
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  downloadCsv(
                    "purchase-orders.csv",
                    ["PO Number", "Date", "Supplier", "Invoice #", "Final Amount", "Payment Status", "Status", "Linked Expense ID"],
                    (purchasesQuery.data?.purchases ?? []).map((p) => [p.poNumber, p.purchaseDate, p.supplierName, p.invoiceNumber, p.finalAmount, p.paymentStatus, p.status, p.linkedExpenseId || ""]),
                  )
                }
              >
                <Download size={13} /> Excel
              </Button>
            }
          >
            <WorkspaceTable
              caption="Purchase orders"
              columns={[{ label: "PO # & Date" }, { label: "Supplier" }, { label: "Amount", numeric: true }, { label: "Status" }, { label: "Actions" }]}
              empty="No purchase orders recorded."
            >
              {(purchasesQuery.data?.purchases ?? []).map((p) => (
                <tr key={p.id}>
                  <td className="text-xs tabular-nums"><strong>{p.poNumber}</strong><br />{p.purchaseDate}</td>
                  <td>{p.supplierName}</td>
                  <td className="text-right font-bold tabular-nums">{formatInr(p.finalAmount)}</td>
                  <td><StatusPill tone={toneForStatus(p.status)}>{p.status.replace("_", " ")}</StatusPill></td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {canApprove && p.status === "pending_approval" && (
                        <>
                          <Button type="button" size="sm" onClick={() => runAction(p.id, () => approvePurchase(token, p.id), "PO approved.", [purchasesQuery])}>Approve</Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => runAction(p.id, () => rejectPurchase(token, p.id, "Rejected by Principal/Admin"), "PO rejected.", [purchasesQuery])}>Reject</Button>
                        </>
                      )}
                      {(isAdmin || isAccounts) && ["approved", "partially_received"].includes(p.status) && (
                        <Button type="button" size="sm" onClick={() => runAction(p.id, () => receivePurchase(token, p.id, { recordAsExpense: true }), "Stock received & linked to Expenses.", [purchasesQuery, itemsQuery])}>
                          Receive Stock & Record Expense
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}

      {/* SUPPLIERS */}
      {tab === "suppliers" && (
        <div className="grid gap-4 lg:grid-cols-[0.9fr_1.5fr]">
          <Panel title="Add Supplier">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction("sup", () => createSupplier(token, { name: supName.trim(), mobile: supPhone.trim(), gstNumber: supGst.trim() }), "Supplier added.", [suppliersQuery]);
                setSupName(""); setSupPhone(""); setSupGst("");
              }}
              className="space-y-3 p-4"
            >
              <input required value={supName} onChange={(e) => setSupName(e.target.value)} placeholder="Supplier Name" className="h-9 w-full rounded-md border bg-background px-2 text-sm" />
              <input value={supPhone} onChange={(e) => setSupPhone(e.target.value)} placeholder="Mobile Number" className="h-9 w-full rounded-md border bg-background px-2 text-sm" />
              <input value={supGst} onChange={(e) => setSupGst(e.target.value)} placeholder="GST Number" className="h-9 w-full rounded-md border bg-background px-2 text-sm" />
              <Button type="submit" size="sm">Save Supplier</Button>
            </form>
          </Panel>
          <Panel
            title="Suppliers Directory"
            action={
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  downloadCsv(
                    "inventory-suppliers.csv",
                    ["Supplier Code", "Name", "Business Name", "Contact Person", "Mobile", "Email", "GST Number", "Total Purchases", "Status"],
                    suppliers.map((s) => [s.supplierCode, s.name, s.businessName, s.contactPerson, s.mobile, s.email, s.gstNumber, s.totalPurchaseAmount ?? 0, s.isActive ? "Active" : "Inactive"]),
                  )
                }
              >
                <Download size={13} /> Excel
              </Button>
            }
          >
            <WorkspaceTable caption="Suppliers" columns={[{ label: "Code" }, { label: "Name" }, { label: "Phone" }, { label: "GST" }, { label: "Purchases", numeric: true }]} empty="No suppliers.">
              {suppliers.map((s) => (
                <tr key={s.id}>
                  <td className="text-xs tabular-nums">{s.supplierCode}</td>
                  <td className="font-semibold">{s.name}</td>
                  <td className="text-xs">{s.mobile || "—"}</td>
                  <td className="text-xs">{s.gstNumber || "—"}</td>
                  <td className="text-right tabular-nums">{formatInr(s.totalPurchaseAmount)}</td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}

      {/* STOCK MOVEMENTS */}
      {tab === "movements" && (
        <div className="space-y-4">
          {isAdmin && (
            <Panel title="Record Stock In / Out">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runAction("mov", () => createStockMovement(token, { itemId: movItemId || items[0]?.id, movementType: movType, quantity: Number(movQty), destination: movDest.trim(), reason: movReason.trim() }), "Stock movement recorded.", [movementsQuery, itemsQuery]);
                  setMovReason("");
                }}
                className="grid gap-3 p-4 sm:grid-cols-5"
              >
                <select value={movItemId || items[0]?.id || ""} onChange={(e) => setMovItemId(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                  {items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.currentQuantity})</option>)}
                </select>
                <select value={movType} onChange={(e) => setMovType(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                  <option value="stock_out">Stock Out</option>
                  <option value="stock_in">Stock In</option>
                  <option value="adjustment">Adjustment (-)</option>
                </select>
                <input type="number" required min="1" value={movQty} onChange={(e) => setMovQty(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm" />
                <input value={movDest} onChange={(e) => setMovDest(e.target.value)} placeholder="Destination / Dept" className="h-9 rounded-md border bg-background px-2 text-sm" />
                <Button type="submit" size="sm">Record</Button>
              </form>
            </Panel>
          )}
          <Panel
            title="Immutable Stock Movement History"
            action={
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  downloadCsv(
                    "stock-movements.csv",
                    ["ID", "Date", "SKU", "Item", "Type", "Sub-Type", "Quantity", "Previous Qty", "New Qty", "Source", "Destination", "Issued By", "Reason"],
                    (movementsQuery.data?.movements ?? []).map((m) => [m.id, m.movementDate, m.sku, m.itemName, m.movementType, m.subType, m.quantity, m.previousQty, m.newQty, m.source, m.destination, m.issuedByName, m.reason]),
                  )
                }
              >
                <Download size={13} /> Excel
              </Button>
            }
          >
            <WorkspaceTable caption="Stock movements" columns={[{ label: "Date" }, { label: "Item" }, { label: "Type" }, { label: "Qty", numeric: true }, { label: "Prev → New", numeric: true }, { label: "Reason / Dest" }]} empty="No stock movements.">
              {(movementsQuery.data?.movements ?? []).map((m) => (
                <tr key={m.id}>
                  <td className="text-xs tabular-nums">{m.movementDate}</td>
                  <td className="font-semibold text-xs">{m.itemName}</td>
                  <td><StatusPill tone={m.movementType === "stock_in" ? "success" : "warning"}>{m.movementType.replace("_", " ")}</StatusPill></td>
                  <td className="text-right tabular-nums">{m.quantity}</td>
                  <td className="text-right tabular-nums text-xs">{m.previousQty} → {m.newQty}</td>
                  <td className="text-xs">{m.destination || m.reason || "—"}</td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}

      {/* DISTRIBUTIONS */}
      {tab === "distributions" && (
        <Panel
          title="Stock Distribution History"
          action={
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                downloadCsv(
                  "stock-distributions.csv",
                  ["ID", "Issue Date", "Item", "Quantity", "Recipient Type", "Recipient", "Department", "Status", "Remarks"],
                  (distQuery.data?.distributions ?? []).map((d) => [d.id, d.issueDate, d.itemName, d.quantity, d.recipientType, d.recipientName, d.department, d.status, d.remarks]),
                )
              }
            >
              <Download size={13} /> Excel
            </Button>
          }
        >
          <WorkspaceTable caption="Distributions" columns={[{ label: "Date" }, { label: "Item" }, { label: "Qty", numeric: true }, { label: "Recipient" }, { label: "Department" }, { label: "Status" }]} empty="No distributions yet.">
            {(distQuery.data?.distributions ?? []).map((d) => (
              <tr key={d.id}>
                <td className="text-xs tabular-nums">{d.issueDate}</td>
                <td className="font-semibold">{d.itemName}</td>
                <td className="text-right tabular-nums">{d.quantity}</td>
                <td>{d.recipientName}</td>
                <td className="text-xs">{d.department || d.recipientType}</td>
                <td><StatusPill tone={toneForStatus(d.status)}>{d.status}</StatusPill></td>
              </tr>
            ))}
          </WorkspaceTable>
        </Panel>
      )}

      {/* ASSETS */}
      {tab === "assets" && (
        <div className="space-y-4">
          {isAdmin && (
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="Register Fixed Asset">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runAction("asset", () => createAsset(token, { name: assetName.trim(), categoryId: assetCatId || categories[0]?.id, serialNumber: assetSerial.trim(), purchaseCost: Number(assetCost || 0), currentLocation: assetLoc.trim() }), "Asset registered.", [assetsQuery]);
                    setAssetName(""); setAssetSerial("");
                  }}
                  className="grid gap-2 p-4 sm:grid-cols-2"
                >
                  <input required value={assetName} onChange={(e) => setAssetName(e.target.value)} placeholder="Asset Name (e.g. Dell Laptop)" className="h-9 rounded-md border bg-background px-2 text-sm" />
                  <select value={assetCatId || categories[0]?.id || ""} onChange={(e) => setAssetCatId(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <input value={assetSerial} onChange={(e) => setAssetSerial(e.target.value)} placeholder="Serial Number" className="h-9 rounded-md border bg-background px-2 text-sm" />
                  <input type="number" min="0" value={assetCost} onChange={(e) => setAssetCost(e.target.value)} placeholder="Cost" className="h-9 rounded-md border bg-background px-2 text-sm" />
                  <input value={assetLoc} onChange={(e) => setAssetLoc(e.target.value)} placeholder="Location (e.g. Computer Lab)" className="h-9 rounded-md border bg-background px-2 text-sm" />
                  <Button type="submit" size="sm">Register Asset</Button>
                </form>
              </Panel>
              <Panel title="Assign Asset to Staff">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runAction("assign", () => assignAsset(token, assignTargetId, { staffIdentityId: assignStaffId || staff[0]?.id }), "Asset assigned.", [assetsQuery]);
                  }}
                  className="grid gap-2 p-4"
                >
                  <select required value={assignTargetId} onChange={(e) => setAssignTargetId(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                    <option value="">Select available asset…</option>
                    {(assetsQuery.data?.assets ?? []).filter((a) => a.status === "available").map((a) => (
                      <option key={a.id} value={a.id}>{a.assetCode} · {a.name}</option>
                    ))}
                  </select>
                  <select required value={assignStaffId || staff[0]?.id || ""} onChange={(e) => setAssignStaffId(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
                    {staff.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.employeeCode})</option>)}
                  </select>
                  <Button type="submit" size="sm" disabled={!assignTargetId}>Assign Asset</Button>
                </form>
              </Panel>
            </div>
          )}

          <Panel
            title={isManager ? "Fixed Asset Register" : "My Assigned Assets"}
            action={
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  downloadCsv(
                    "fixed-assets.csv",
                    ["Asset Code", "Name", "Category", "Serial Number", "Brand", "Model", "Purchase Date", "Purchase Cost", "Location", "Assigned To", "Condition", "Status"],
                    (assetsQuery.data?.assets ?? []).map((a) => [a.assetCode, a.name, a.categoryName, a.serialNumber, a.brand, a.model, a.purchaseDate, a.purchaseCost, a.currentLocation, a.assignedStaffName, a.condition, a.status]),
                  )
                }
              >
                <Download size={13} /> Excel
              </Button>
            }
          >
            <WorkspaceTable
              caption="Fixed assets"
              columns={[{ label: "Asset ID" }, { label: "Name & Serial" }, { label: "Category" }, { label: "Location / Assignee" }, { label: "Status" }, { label: "Action" }]}
              empty="No assets found."
            >
              {(assetsQuery.data?.assets ?? []).map((a) => (
                <tr key={a.id}>
                  <td className="tabular-nums text-xs font-semibold">{a.assetCode}</td>
                  <td><div className="font-semibold">{a.name}</div><div className="text-xs text-muted-foreground">{a.serialNumber || "—"}</div></td>
                  <td className="text-xs">{a.categoryName}</td>
                  <td className="text-xs">{a.assignedStaffName || a.currentLocation || "Store"}</td>
                  <td><StatusPill tone={toneForStatus(a.status)}>{a.status.replace("_", " ")}</StatusPill></td>
                  <td>
                    {isAdmin && a.status === "assigned" && (
                      <Button type="button" size="sm" variant="outline" onClick={() => runAction(a.id, () => returnAsset(token, a.id, { conditionAtReturn: "good" }), "Asset returned.", [assetsQuery])}>
                        Return
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}

      {/* MAINTENANCE */}
      {tab === "maintenance" && (
        <div className="grid gap-4 lg:grid-cols-[0.9fr_1.5fr]">
          <Panel title="Report Maintenance / Repair">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction("maint", () => createMaintenance(token, { assetId: maintAssetId || null, problemDescription: maintDesc.trim(), estimatedCost: Number(maintCost || 0) }), "Maintenance reported.", [maintQuery, assetsQuery]);
                setMaintDesc("");
              }}
              className="space-y-3 p-4"
            >
              <select value={maintAssetId} onChange={(e) => setMaintAssetId(e.target.value)} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="">Select Asset (optional)</option>
                {(assetsQuery.data?.assets ?? []).map((a) => <option key={a.id} value={a.id}>{a.assetCode} · {a.name}</option>)}
              </select>
              <textarea required rows={2} value={maintDesc} onChange={(e) => setMaintDesc(e.target.value)} placeholder="Problem description…" className="w-full rounded-md border bg-background p-2 text-sm" />
              <input type="number" min="0" value={maintCost} onChange={(e) => setMaintCost(e.target.value)} placeholder="Estimated cost" className="h-9 w-full rounded-md border bg-background px-2 text-sm" />
              <Button type="submit" size="sm"><Wrench size={13} /> Report</Button>
            </form>
          </Panel>
          <Panel
            title="Maintenance & Repairs"
            action={
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  downloadCsv(
                    "asset-maintenance.csv",
                    ["ID", "Reported Date", "Target", "Type", "Problem", "Technician/Vendor", "Estimated Cost", "Actual Cost", "Completion Date", "Status", "Linked Expense ID"],
                    (maintQuery.data?.maintenance ?? []).map((m) => [m.id, m.reportedDate, m.targetName, m.maintenanceType, m.problemDescription, m.technicianVendor, m.estimatedCost, m.actualCost, m.completionDate, m.status, m.linkedExpenseId || ""]),
                  )
                }
              >
                <Download size={13} /> Excel
              </Button>
            }
          >
            <WorkspaceTable caption="Maintenance" columns={[{ label: "Date" }, { label: "Equipment" }, { label: "Issue" }, { label: "Cost", numeric: true }, { label: "Status" }, { label: "Action" }]} empty="No maintenance records.">
              {(maintQuery.data?.maintenance ?? []).map((m) => (
                <tr key={m.id}>
                  <td className="text-xs tabular-nums">{m.reportedDate}</td>
                  <td className="font-semibold text-xs">{m.targetName}</td>
                  <td className="text-xs">{m.problemDescription}</td>
                  <td className="text-right tabular-nums">{formatInr(m.actualCost || m.estimatedCost)}</td>
                  <td><StatusPill tone={toneForStatus(m.status)}>{m.status.replace("_", " ")}</StatusPill></td>
                  <td>
                    {canApprove && m.status !== "completed" && (
                      <Button type="button" size="sm" onClick={() => runAction(m.id, () => updateMaintenance(token, m.id, { status: "completed", actualCost: m.estimatedCost, recordAsExpense: m.estimatedCost > 0 }), "Maintenance completed.", [maintQuery, assetsQuery])}>
                        Complete
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}

      {/* DAMAGE & LOSS */}
      {tab === "damage" && (
        <div className="grid gap-4 lg:grid-cols-[0.9fr_1.5fr]">
          <Panel title="Report Damage / Loss">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction("dmg", () => createDamageReport(token, { targetType: "item", itemId: dmgItemId || items[0]?.id, damageType: dmgType, quantity: Number(dmgQty || 1), description: dmgDesc.trim() }), "Damage report submitted.", [damageQuery]);
                setDmgDesc("");
              }}
              className="space-y-3 p-4"
            >
              <select required value={dmgItemId || items[0]?.id || ""} onChange={(e) => setDmgItemId(e.target.value)} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                {items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.currentQuantity})</option>)}
              </select>
              <select value={dmgType} onChange={(e) => setDmgType(e.target.value)} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="damaged">Damaged</option>
                <option value="lost">Lost</option>
                <option value="missing">Missing</option>
                <option value="beyond_repair">Beyond Repair</option>
                <option value="disposed">Disposed</option>
              </select>
              <input type="number" min="1" value={dmgQty} onChange={(e) => setDmgQty(e.target.value)} className="h-9 w-full rounded-md border bg-background px-2 text-sm" />
              <textarea required rows={2} value={dmgDesc} onChange={(e) => setDmgDesc(e.target.value)} placeholder="Description…" className="w-full rounded-md border bg-background p-2 text-sm" />
              <Button type="submit" size="sm">Submit Report</Button>
            </form>
          </Panel>
          <Panel
            title="Damage & Loss Reports"
            action={
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  downloadCsv(
                    "damage-loss-reports.csv",
                    ["ID", "Reported Date", "Target Type", "Item/Asset", "Damage Type", "Qty", "Estimated Loss", "Description", "Status", "Approved By"],
                    (damageQuery.data?.reports ?? []).map((r) => [r.id, r.reportedDate, r.targetType, r.targetName, r.damageType, r.quantity, r.estimatedLoss, r.description, r.status, r.approvedByName]),
                  )
                }
              >
                <Download size={13} /> Excel
              </Button>
            }
          >
            <WorkspaceTable caption="Damage reports" columns={[{ label: "Date" }, { label: "Item / Asset" }, { label: "Type" }, { label: "Qty", numeric: true }, { label: "Status" }, { label: "Action" }]} empty="No damage reports.">
              {(damageQuery.data?.reports ?? []).map((r) => (
                <tr key={r.id}>
                  <td className="text-xs tabular-nums">{r.reportedDate}</td>
                  <td className="font-semibold text-xs">{r.targetName}</td>
                  <td className="text-xs capitalize">{r.damageType.replace("_", " ")}</td>
                  <td className="text-right tabular-nums">{r.quantity}</td>
                  <td><StatusPill tone={toneForStatus(r.status)}>{r.status}</StatusPill></td>
                  <td>
                    {canApprove && r.status === "pending" && (
                      <Button type="button" size="sm" onClick={() => runAction(r.id, () => approveDamageReport(token, r.id), "Write-off approved & stock adjusted.", [damageQuery, itemsQuery])}>
                        Approve Write-off
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}

      {/* STOCK AUDITS */}
      {tab === "audits" && (
        <div className="grid gap-4 lg:grid-cols-[0.9fr_1.5fr]">
          {isAdmin && (
            <Panel title="New Physical Stock Verification">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runAction("aud", () => createStockAudit(token, { items: [{ itemId: auditItemId || items[0]?.id, physicalQty: Number(auditPhysical || 0) }] }), "Stock verification submitted.", [auditQuery]);
                }}
                className="space-y-3 p-4"
              >
                <select required value={auditItemId || items[0]?.id || ""} onChange={(e) => setAuditItemId(e.target.value)} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                  {items.map((i) => <option key={i.id} value={i.id}>{i.name} (System: {i.currentQuantity})</option>)}
                </select>
                <input type="number" min="0" required value={auditPhysical} onChange={(e) => setAuditPhysical(e.target.value)} placeholder="Physical Count" className="h-9 w-full rounded-md border bg-background px-2 text-sm" />
                <Button type="submit" size="sm">Submit Count</Button>
              </form>
            </Panel>
          )}
          <Panel
            title="Stock Audits"
            action={
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  downloadCsv(
                    "stock-audits.csv",
                    ["Audit ID", "Date", "Items Counted", "Discrepancies", "Status", "Created By", "Approved By"],
                    (auditQuery.data?.audits ?? []).map((a) => [a.id, a.auditDate, a.items.length, a.items.map((x) => `${x.itemName}: ${x.difference >= 0 ? `+${x.difference}` : x.difference}`).join("; "), a.status, a.createdByName, a.approvedByName]),
                  )
                }
              >
                <Download size={13} /> Excel
              </Button>
            }
          >
            <WorkspaceTable caption="Stock audits" columns={[{ label: "Date" }, { label: "Audit ID" }, { label: "Discrepancies" }, { label: "Status" }, { label: "Action" }]} empty="No audits yet.">
              {(auditQuery.data?.audits ?? []).map((a) => (
                <tr key={a.id}>
                  <td className="text-xs tabular-nums">{a.auditDate}</td>
                  <td className="text-xs">#{a.id}</td>
                  <td className="text-xs">{a.items.map((x) => `${x.itemName}: ${x.difference >= 0 ? `+${x.difference}` : x.difference}`).join(", ")}</td>
                  <td><StatusPill tone={toneForStatus(a.status)}>{a.status.replace("_", " ")}</StatusPill></td>
                  <td>
                    {canApprove && a.status === "pending_approval" && (
                      <Button type="button" size="sm" onClick={() => runAction(a.id, () => approveStockAudit(token, a.id), "Reconciliation approved & stock updated.", [auditQuery, itemsQuery])}>
                        <CheckCircle2 size={13} /> Approve Reconciliation
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}

      {/* CATEGORIES */}
      {tab === "categories" && (
        <div className="grid gap-4 lg:grid-cols-[0.8fr_1.6fr]">
          {isAdmin && (
            <Panel title="Add Inventory Category">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runAction("cat", () => createInventoryCategory(token, { name: catName.trim(), categoryType: catType }), "Category added.", [catsQuery]);
                  setCatName("");
                }}
                className="space-y-3 p-4"
              >
                <input required value={catName} onChange={(e) => setCatName(e.target.value)} placeholder="Category Name" className="h-9 w-full rounded-md border bg-background px-2 text-sm" />
                <select value={catType} onChange={(e) => setCatType(e.target.value)} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                  <option value="consumable">Consumable</option>
                  <option value="fixed_asset">Fixed Asset</option>
                </select>
                <Button type="submit" size="sm">Add Category</Button>
              </form>
            </Panel>
          )}
          <Panel
            title="Inventory Categories (18 Defaults + Custom)"
            action={
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  downloadCsv(
                    "inventory-categories.csv",
                    ["ID", "Name", "Type", "Description", "Item Count", "Total Qty", "Status"],
                    categories.map((c) => [c.id, c.name, c.categoryType, c.description, c.itemCount ?? 0, c.totalQuantity ?? 0, c.isActive ? "Active" : "Inactive"]),
                  )
                }
              >
                <Download size={13} /> Excel
              </Button>
            }
          >
            <WorkspaceTable caption="Inventory categories" columns={[{ label: "Name" }, { label: "Type" }, { label: "Items", numeric: true }, { label: "Total Qty", numeric: true }, { label: "Status" }, { label: "Action" }]} empty="No categories.">
              {categories.map((c) => (
                <tr key={c.id}>
                  <td className="font-semibold">{c.name}</td>
                  <td className="text-xs capitalize">{c.categoryType.replace("_", " ")}</td>
                  <td className="text-right tabular-nums">{c.itemCount ?? 0}</td>
                  <td className="text-right tabular-nums">{c.totalQuantity ?? 0}</td>
                  <td><StatusPill tone={c.isActive ? "success" : "muted"}>{c.isActive ? "Active" : "Inactive"}</StatusPill></td>
                  <td>
                    {isAdmin && (
                      <Button type="button" size="sm" variant="outline" onClick={() => runAction(c.id, () => updateInventoryCategory(token, c.id, { isActive: !c.isActive }), "Category updated.", [catsQuery])}>
                        {c.isActive ? "Deactivate" : "Activate"}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}

      {/* REPORTS */}
      {tab === "reports" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4">
            <label className="grid min-w-64 gap-1 text-xs font-semibold">
              Report Type (18 Reports)
              <select value={reportType} onChange={(e) => setReportType(e.target.value)} className="h-9 rounded-md border bg-background px-2 font-normal">
                {INVENTORY_REPORT_TYPES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
              </select>
            </label>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                downloadCsv(
                  `inventory-${reportType}.csv`,
                  ["Item / Reference", "Category / Party", "Qty / Status", "Value / Detail"],
                  (reportsQuery.data?.rows ?? []).map((r) => [r.col1, r.col2, r.col3, r.col4]),
                )
              }
            >
              <Download size={13} /> Excel / CSV
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={async () => {
                const blob = await downloadInventoryReportPdf(token, reportType);
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `inventory-${reportType}.pdf`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              }}
            >
              <Download size={13} /> PDF
            </Button>
          </div>
          <Panel title={INVENTORY_REPORT_TYPES.find((r) => r.id === reportType)?.label || "Report"}>
            <WorkspaceTable caption="Inventory report" columns={[{ label: "Item / Reference" }, { label: "Category / Party" }, { label: "Qty / Status" }, { label: "Value / Detail" }]} empty="No records.">
              {(reportsQuery.data?.rows ?? []).map((r, i) => (
                <tr key={i}>
                  <td className="font-medium">{r.col1}</td>
                  <td className="text-xs">{r.col2}</td>
                  <td className="text-xs">{r.col3}</td>
                  <td className="text-xs">{r.col4}</td>
                </tr>
              ))}
            </WorkspaceTable>
          </Panel>
        </div>
      )}
    </div>
  );
}
