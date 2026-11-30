import { google, type sheets_v4 } from "googleapis";
import { ACCESS_PAGES, isViewOnlyAccessPage, type AccessPermission } from "@/lib/access-pages";
import { createReadCache } from "@/lib/read-cache";
import { approvalKey, validPackageScopes, type PermissionPackage } from "./approval-packages";
import { availablePermissions } from "./access-pages";

const CACHE_TTL_MS = 30_000;
const REQUESTS_SHEET = "Requests";
export const REQUEST_HEADERS = [
  "Timestamp", "Full Name", "Email", "Department", "Reason", "Status",
  "Page", "Permission", "Role", "Reviewer", "Reviewed At", "Request ID",
] as const;

export type AccessRole = "super_admin" | "admin" | "user";
export type RequestStatus = "Pending" | "Approved" | "Denied";

export interface AccessRequestRecord {
  row: number;
  timestamp: string;
  name: string;
  email: string;
  department: string;
  reason: string;
  status: RequestStatus;
  page: string;
  permission: AccessPermission;
  role: AccessRole;
  reviewer: string;
  reviewedAt: string;
  requestId: string;
}

export interface AccessProfile {
  email: string;
  role: AccessRole;
  canSignIn: boolean;
  permissions: Record<string, AccessPermission>;
}

/**
 * 项目 Owner 必须始终可编辑。
 * 这份代码级白名单不依赖本地 .env、审批表或 Google Sheets 网络状态，
 * 避免 Owner 在重启、换机器或 Sheets 短暂不可用时被错误降级为只读。
 */
const CODE_OWNER_EMAILS = ["yuanyl10@motorola.com"];

export function isAdministrationOwner(email: string | null | undefined): boolean {
  return CODE_OWNER_EMAILS.includes(email?.trim().toLowerCase() ?? "");
}

let sheetClient: sheets_v4.Sheets | null = null;

function getSheets(): sheets_v4.Sheets {
  if (!sheetClient) {
    const auth = new google.auth.GoogleAuth({
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });
    sheetClient = google.sheets({ version: "v4", auth });
  }
  return sheetClient;
}

function envEmails(name: string): string[] {
  return (process.env[name] ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
}

function ownerEmails(): Set<string> {
  return new Set([...CODE_OWNER_EMAILS, ...envEmails("SUPER_ADMIN_EMAILS")]);
}

function parseStatus(value: unknown): RequestStatus {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (normalized === "approved") return "Approved";
  if (normalized === "denied" || normalized === "rejected") return "Denied";
  return "Pending";
}

function parseRows(values: unknown[][]): AccessRequestRecord[] {
  return values.slice(1).map((row, index) => ({
    row: index + 2,
    timestamp: String(row[0] ?? ""),
    name: String(row[1] ?? ""),
    email: String(row[2] ?? "").trim().toLowerCase(),
    department: String(row[3] ?? ""),
    reason: String(row[4] ?? ""),
    status: parseStatus(row[5]),
    // Old six-column Approved rows remain global editors for backwards compatibility.
    page: String(row[6] ?? "*").trim() || "*",
    permission: (String(row[7] ?? "edit").trim().toLowerCase() === "view" ? "view" : "edit") as AccessPermission,
    role: (String(row[8] ?? "user").trim().toLowerCase() === "admin" ? "admin" : "user") as AccessRole,
    reviewer: String(row[9] ?? ""),
    reviewedAt: String(row[10] ?? ""),
    requestId: String(row[11] ?? ""),
  })).filter((row) => row.email);
}

async function ensureHeaders(): Promise<void> {
  const id = requireSpreadsheetId();
  const response = await getSheets().spreadsheets.values.get({
    spreadsheetId: id,
    range: `${REQUESTS_SHEET}!A1:L1`,
  });
  const existing = response.data.values?.[0] ?? [];
  if (REQUEST_HEADERS.every((header, index) => existing[index] === header)) return;
  await getSheets().spreadsheets.values.update({
    spreadsheetId: id,
    range: `${REQUESTS_SHEET}!A1:L1`,
    valueInputOption: "RAW",
    requestBody: { values: [[...REQUEST_HEADERS]] },
  });
}

function requireSpreadsheetId(): string {
  const id = process.env.ACCESS_REQUESTS_SPREADSHEET_ID;
  if (!id) throw new Error("ACCESS_REQUESTS_SPREADSHEET_ID 未配置");
  return id;
}

export function invalidateAccessCache(): void {
  accessReadCache.invalidate();
}

const accessReadCache = createReadCache(CACHE_TTL_MS, async (): Promise<AccessRequestRecord[]> => {
  const id = requireSpreadsheetId();
  const res = await getSheets().spreadsheets.values.get({
    spreadsheetId: id,
    range: `${REQUESTS_SHEET}!A:L`,
  });
  const values = res.data.values ?? [];
  if (!REQUEST_HEADERS.every((header, index) => values[0]?.[index] === header)) {
    await getSheets().spreadsheets.values.update({
      spreadsheetId: id,
      range: `${REQUESTS_SHEET}!A1:L1`,
      valueInputOption: "RAW",
      requestBody: { values: [[...REQUEST_HEADERS]] },
    });
  }
  return parseRows(values);
}, 5_000);

export function listAccessRequests(): Promise<AccessRequestRecord[]> {
  return accessReadCache.get();
}

export async function getAccessProfile(email: string): Promise<AccessProfile> {
  const e = email.trim().toLowerCase();
  const permissions: Record<string, AccessPermission> = {};
  if (!e) return { email: e, role: "user", canSignIn: false, permissions };
  if (ownerEmails().has(e)) return { email: e, role: "super_admin", canSignIn: true, permissions: { "*": "edit" } };
  if (envEmails("ADMIN_EMAILS").includes(e)) return { email: e, role: "admin", canSignIn: true, permissions: { "*": "edit" } };
  if (envEmails("EDITOR_EMAILS").includes(e)) return { email: e, role: "user", canSignIn: true, permissions: { "*": "edit" } };

  try {
    const approved = (await listAccessRequests()).filter((row) => row.email === e && row.status === "Approved");
    const role: AccessRole = approved.some((row) => row.role === "admin") ? "admin" : "user";
    for (const row of approved) {
      const current = permissions[row.page];
      if (!current || row.permission === "edit") permissions[row.page] = row.permission;
    }
    if (role === "admin") permissions["*"] = "edit";
    return { email: e, role, canSignIn: approved.length > 0, permissions };
  } catch (err) {
    console.error("[access-approval] 读取审批表失败");
    throw err;
  }
}

export async function isApprovedUser(email: string): Promise<boolean> {
  return (await getAccessProfile(email)).canSignIn;
}

export function permissionFor(profile: AccessProfile, page: string): AccessPermission | null {
  const direct = profile.permissions[page] ?? profile.permissions["*"] ?? null;
  if (isViewOnlyAccessPage(page)) return direct ? "view" : null;
  if (direct) return direct;
  if (page === "resource" && ["resource-pdi-ii", "resource-pdiii", "resource-pdiv"].some((scope) => profile.permissions[scope])) return "view";
  if (["resource-pdi-ii", "resource-pdiii", "resource-pdiv"].includes(page)) return profile.permissions.resource ?? null;
  if (page === "schedule" && ["schedule-hw", "schedule-sw", "schedule-camera"].some((scope) => profile.permissions[scope])) {
    return "view";
  }
  if (page === "component") {
    // Legacy Details Add grants now inherit the merged Details edit-and-add permission.
    const legacyDetails = profile.permissions["component-add"];
    if (legacyDetails) return legacyDetails;
    if (Object.keys(profile.permissions).some((scope) =>
      scope.startsWith("component-header-") || ["component-aggregated", "component-columns"].includes(scope),
    )) return "view";
  }
  return null;
}

export async function reviewAccessRequest(
  row: number,
  status: Exclude<RequestStatus, "Pending">,
  reviewer: string,
): Promise<void> {
  if (!Number.isInteger(row) || row < 2) throw new Error("无效的申请行");
  const id = requireSpreadsheetId();
  await getSheets().spreadsheets.values.batchUpdate({
    spreadsheetId: id,
    requestBody: {
      valueInputOption: "RAW",
      data: [
        { range: `${REQUESTS_SHEET}!F${row}`, values: [[status]] },
        { range: `${REQUESTS_SHEET}!J${row}:K${row}`, values: [[reviewer, new Date().toISOString()]] },
      ],
    },
  });
  invalidateAccessCache();
}

export async function updateAccessRequestScope(
  row: number,
  page: string,
  permission: AccessPermission,
  reviewer: string,
): Promise<void> {
  if (!Number.isInteger(row) || row < 2) throw new Error("无效的申请行");
  const id = requireSpreadsheetId();
  await getSheets().spreadsheets.values.batchUpdate({
    spreadsheetId: id,
    requestBody: {
      valueInputOption: "RAW",
      data: [
        { range: `${REQUESTS_SHEET}!G${row}:H${row}`, values: [[page, permission]] },
        { range: `${REQUESTS_SHEET}!J${row}:K${row}`, values: [[reviewer, new Date().toISOString()]] },
      ],
    },
  });
  invalidateAccessCache();
}

export async function setAdministrator(email: string, enabled: boolean, reviewer: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) throw new Error("邮箱不能为空");
  if (!enabled) {
    const rows = (await listAccessRequests()).filter((row) => row.email === normalized && row.role === "admin" && row.status === "Approved");
    for (const row of rows) await reviewAccessRequest(row.row, "Denied", reviewer);
    return;
  }
  const now = new Date().toISOString();
  await getSheets().spreadsheets.values.append({
    spreadsheetId: requireSpreadsheetId(),
    range: `${REQUESTS_SHEET}!A:L`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values: [[now, "Administrator", normalized, "", "Administrator role granted", "Approved", "*", "edit", "admin", reviewer, now, crypto.randomUUID()]] },
  });
  invalidateAccessCache();
}

export async function appendAccessRequests(inputs: Array<{
  name: string; email: string; department: string; reason: string;
  page: string; permission: AccessPermission;
}>): Promise<void> {
  if (inputs.length === 0) return;
  await ensureHeaders();
  const timestamp = new Date().toISOString();
  const requestId = crypto.randomUUID();
  await getSheets().spreadsheets.values.append({
    spreadsheetId: requireSpreadsheetId(),
    range: `${REQUESTS_SHEET}!A:L`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: inputs.map((input) => [
        timestamp, input.name, input.email, input.department, input.reason,
        "Pending", input.page, input.permission, "user", "", "", requestId,
      ]),
    },
  });
  invalidateAccessCache();
}

export function accessiblePageIds(profile: AccessProfile): string[] {
  if (profile.permissions["*"]) return ACCESS_PAGES.map((page) => page.id);
  return ACCESS_PAGES.filter((page) => permissionFor(profile, page.id)).map((page) => page.id);
}

export class ApprovalConflict extends Error {}

async function freshRequestRows() {
  const result = await getSheets().spreadsheets.values.get({ spreadsheetId: requireSpreadsheetId(), range: "Requests!A:L" });
  return parseRows(result.data.values ?? []);
}

export async function approveSelected(keys: string[], reviewer: string, role: AccessRole) {
  const current = new Map((await freshRequestRows()).map(row => [approvalKey(row), row]));
  const now = new Date().toISOString();
  const data = keys.flatMap(key => {
    const row = current.get(key);
    if (!row || row.status !== "Pending") throw new ApprovalConflict("A selected request has changed. Refresh and review your selection.");
    if ((row.role === "admin" && role !== "super_admin") || !availablePermissions(row.page).includes(row.permission))
      throw new ApprovalConflict("A selected request has an unsupported permission or role. Review it individually.");
    return [{ range: `Requests!F${row.row}`, values: [["Approved"]] }, { range: `Requests!J${row.row}:K${row.row}`, values: [[reviewer, now]] }];
  });
  await getSheets().spreadsheets.values.batchUpdate({ spreadsheetId: requireSpreadsheetId(), requestBody: { valueInputOption: "RAW", data } });
  invalidateAccessCache();
}

const PACKAGE_SHEET = "Permission Packages";
const packageRange = "'Permission Packages'!A:D";
async function accessSheets() {
  const { data } = await getSheets().spreadsheets.get({ spreadsheetId: requireSpreadsheetId(), fields: "sheets.properties(sheetId,title)" });
  return data.sheets?.map(sheet => sheet.properties) ?? [];
}

// Reading the admin UI never creates a sheet. Create it only when saving the first package.
export async function listPermissionPackages(): Promise<PermissionPackage[]> {
  if (!(await accessSheets()).some(s => s?.title === PACKAGE_SHEET)) return [];
  const { data } = await getSheets().spreadsheets.values.get({ spreadsheetId: requireSpreadsheetId(), range: packageRange });
  return (data.values ?? []).slice(1).map(([id, name, json, published]) => {
    const scopes: unknown = JSON.parse(json);
    if (!validPackageScopes(scopes)) throw new Error("Invalid stored permission package");
    return { id, name, scopes, published: String(published).toLowerCase() === "true" };
  });
}

const publicPackages = createReadCache(30_000, async () => (await listPermissionPackages()).filter(p => p.published));
export const listPublishedPackages = () => publicPackages.get();

export async function savePermissionPackage(name: string, scopes: PermissionPackage["scopes"], published: boolean | undefined, id?: string) {
  const spreadsheetId = requireSpreadsheetId(), sheets = getSheets().spreadsheets;
  const packages = await listPermissionPackages();
  const index = packages.findIndex(p => p.id === id);
  if (id && index < 0) throw new ApprovalConflict("Package no longer available.");
  if (packages.some(p => p.id !== id && p.name.toLowerCase() === name.toLowerCase())) throw new ApprovalConflict("A package with that name already exists.");
  const pkg = { id: id ?? crypto.randomUUID(), name, scopes, published: published ?? packages[index]?.published ?? false };
  if (!packages.length && !(await accessSheets()).some(s => s?.title === PACKAGE_SHEET)) {
    await sheets.batchUpdate({ spreadsheetId, requestBody: { requests: [{ addSheet: { properties: { title: PACKAGE_SHEET } } }] } });
  }
  const header = [["package_id", "name", "permissions_json", "published"]];
  const values = [[pkg.id, name, JSON.stringify(scopes), pkg.published]];
  if (id) {
    const n = index + 2;
    await sheets.values.batchUpdate({ spreadsheetId, requestBody: { valueInputOption: "RAW", data: [
      { range: "'Permission Packages'!A1:D1", values: header },
      published === undefined ? { range: `'Permission Packages'!A${n}:C${n}`, values: [values[0].slice(0,3)] } : { range: `'Permission Packages'!A${n}:D${n}`, values },
    ] } });
  } else {
    await sheets.values.update({ spreadsheetId, range: "'Permission Packages'!A1:D1", valueInputOption: "RAW", requestBody: { values: header } });
    await sheets.values.append({ spreadsheetId, range: packageRange, valueInputOption: "RAW", requestBody: { values } });
  }
  publicPackages.invalidate();
  return pkg;
}

export async function setPackageVisibility(id: string, published: boolean) {
  const packages = await listPermissionPackages();
  const index = packages.findIndex(pkg => pkg.id === id);
  if (index < 0) throw new ApprovalConflict("Package no longer available.");
  await getSheets().spreadsheets.values.batchUpdate({ spreadsheetId: requireSpreadsheetId(), requestBody: { valueInputOption: "RAW", data: [
    { range: "'Permission Packages'!D1", values: [["published"]] },
    { range: `'Permission Packages'!D${index + 2}`, values: [[published]] },
  ] } });
  publicPackages.invalidate();
}
