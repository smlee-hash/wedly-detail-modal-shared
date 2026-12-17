// 업체 상세창 체크리스트(노션 NO.818·NO.1003) — 화면 쪽 통로.
// 앱마다 다른 것(API 주소·사업자번호를 찾는 법)은 createChecklistClient 로 받는다.
import { isChecklistSaved, isChecklistSpec, isRecord, parseChecklistAnswers, parseChecklistShared } from "./guards";
import type { ChecklistAnswers, ChecklistFieldError, ChecklistSaved, ChecklistShared, ChecklistSpec } from "./types";

const FAILED = "체크리스트를 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";
const SPEC_REFRESH = "질문지 양식이 바뀌었습니다. 화면을 새로 고쳐 주세요.";
const PDF_FAILED = "질문지 문서를 만들지 못했습니다. 잠시 후 다시 시도해 주세요.";
const NO_BIZNO = "사업자번호가 있는 고객만 체크리스트를 쓸 수 있습니다.";
const FORBIDDEN_FALLBACK = "이 고객을 열람할 권한이 없습니다.";
const GET_TIMEOUT_MS = 20_000;
const WRITE_TIMEOUT_MS = 50_000;
const READ_TIMEOUT_MS = 55_000;
const PDF_TIMEOUT_MS = 40_000;
const TIMEOUT_MESSAGE = "응답이 너무 오래 걸립니다. 잠시 후 다시 시도해 주세요.";
const MAX_LISTED = 40;

export type ChecklistFailure = {
  ok: false;
  message: string;
  errors?: string[];
  fieldErrors?: ChecklistFieldError[];
  code?: "CHECKLIST_CHANGED" | "FORBIDDEN";
  saved?: ChecklistSaved | null;
  /** CHECKLIST_CHANGED 일 때 서버가 가진 공유 값(없으면 필드 없음). */
  shared?: ChecklistShared;
};
export type ChecklistLoadResult =
  | { ok: true; spec: ChecklistSpec; saved: ChecklistSaved | null; shared?: ChecklistShared }
  | ChecklistFailure;
export type ChecklistSaveResult = { ok: true; saved: ChecklistSaved } | ChecklistFailure;
export type ChecklistReadResult = { ok: true; answers: ChecklistAnswers } | ChecklistFailure;
export type ChecklistSheetResult = { ok: true; blob: Blob } | ChecklistFailure;

type ApiBody = {
  ok?: unknown;
  error?: unknown;
  spec?: unknown;
  saved?: unknown;
  shared?: unknown;
  answers?: unknown;
  errors?: unknown;
  fieldErrors?: unknown;
  code?: unknown;
};

export function companyNameOfRow(row: Record<string, unknown>): string | undefined {
  for (const key of ["02상호명", "01업체명", "업체명", "상호", "상호명", "회사명", "companyName", "name"]) {
    const v = row[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return undefined;
}

function cleanErrors(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = raw.filter((e): e is string => typeof e === "string" && e.length > 0).slice(0, MAX_LISTED);
  return out.length > 0 ? out : undefined;
}

function cleanFieldErrors(raw: unknown): ChecklistFieldError[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: ChecklistFieldError[] = [];
  for (const e of raw) {
    if (isRecord(e) && typeof e.field === "string" && typeof e.message === "string") {
      out.push({ field: e.field, message: e.message });
      if (out.length >= MAX_LISTED) break;
    }
  }
  return out.length > 0 ? out : undefined;
}

function failureOf(res: Response, body: ApiBody | null, fallback = FAILED): ChecklistFailure {
  const forbidden = res.status === 403;
  const rawErr = body?.error;
  const errMsg =
    typeof rawErr === "string" && rawErr
      ? rawErr
      : isRecord(rawErr) && typeof rawErr.message === "string" && rawErr.message
        ? rawErr.message
        : null;
  const message = errMsg ?? (forbidden ? FORBIDDEN_FALLBACK : fallback);
  const errors = cleanErrors(body?.errors);
  const fieldErrors = cleanFieldErrors(body?.fieldErrors);
  const changed = body?.code === "CHECKLIST_CHANGED";
  const changedSaved = body?.saved;
  const shared = changed ? parseChecklistShared(body?.shared) : null;
  return {
    ok: false,
    message,
    ...(errors ? { errors } : {}),
    ...(fieldErrors ? { fieldErrors } : {}),
    ...(forbidden ? { code: "FORBIDDEN" as const } : {}),
    ...(changed ? { code: "CHECKLIST_CHANGED" as const, saved: isChecklistSaved(changedSaved) ? changedSaved : null } : {}),
    ...(shared ? { shared } : {}),
  };
}

type Unwrap = NonNullable<ChecklistClientOptions["unwrap"]>;

async function call(url: string, init: RequestInit, timeoutMs: number, unwrap: Unwrap): Promise<{ res: Response; body: ApiBody | null } | ChecklistFailure> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, cache: "no-store", signal: controller.signal });
    const body: unknown = await res.json().catch(() => null);
    return { res, body: isRecord(body) ? unwrap(body) : null };
  } catch (e) {
    return { ok: false, message: e instanceof Error && e.name === "AbortError" ? TIMEOUT_MESSAGE : FAILED };
  } finally {
    clearTimeout(timer);
  }
}

type CompanyRow = Record<string, unknown>;

export type ChecklistClientOptions = {
  /** 이 종류의 API 주소(예: "/api/cert-checklist") — 채우기는 /read, 문서는 /pdf 를 붙여 쓴다. */
  api: string;
  /** 업체 줄에서 사업자번호 10자리를 찾는다(없으면 빈 글). */
  biznoOfRow: (row: CompanyRow) => string;
  /** 서버가 업체를 사업자번호가 아닌 값으로 정하는 앱(ERP 는 줄 번호 entryId)만 준다. */
  companyKey?: { name: string; of: (row: CompanyRow) => string; missing: string };
  /** 응답 봉투가 {ok, …} 가 아닌 앱(ERP 는 {success, data, error})만 준다 — {ok, …} 모양으로 펴서 돌려준다. */
  unwrap?: (body: Record<string, unknown>) => Record<string, unknown>;
};

export type ChecklistClient = {
  biznoOfRow: (row: CompanyRow) => string;
  loadChecklist: (row: CompanyRow) => Promise<ChecklistLoadResult>;
  /** baseSharedAt 은 안 주면(undefined) 서버로 보내지 않는다 — 기업인증은 공유 값이 없다. */
  saveChecklist: (
    row: CompanyRow,
    answers: ChecklistAnswers,
    fileName: string | null,
    baseSavedAt: string | null,
    baseSharedAt?: string | null,
  ) => Promise<ChecklistSaveResult>;
  readChecklistFile: (row: CompanyRow, base64: string) => Promise<ChecklistReadResult>;
  fetchChecklistSheet: (
    row: CompanyRow,
    answers: ChecklistAnswers | null,
    companyName: string | undefined,
    format: "pdf" | "png",
  ) => Promise<ChecklistSheetResult>;
};

export function createChecklistClient({
  api,
  biznoOfRow,
  companyKey = { name: "bizno", of: biznoOfRow, missing: NO_BIZNO },
  unwrap = (body) => body,
}: ChecklistClientOptions): ChecklistClient {
  async function loadChecklist(row: Record<string, unknown>): Promise<ChecklistLoadResult> {
    const company = companyKey.of(row);
    if (!company) return { ok: false, message: companyKey.missing };
    const r = await call(`${api}?${companyKey.name}=${encodeURIComponent(company)}`, { method: "GET" }, GET_TIMEOUT_MS, unwrap);
    if ("message" in r) return r;
    const { res, body } = r;
    if (res.ok && body?.ok === true) {
      const spec = body.spec;
      const saved = body.saved;
      if (!isChecklistSpec(spec)) return { ok: false, message: SPEC_REFRESH };
      if (saved === null || isChecklistSaved(saved)) {
        const shared = parseChecklistShared(body.shared);
        return { ok: true, spec, saved, ...(shared ? { shared } : {}) };
      }
    }
    return failureOf(res, body);
  }

  async function saveChecklist(
    row: Record<string, unknown>,
    answers: ChecklistAnswers,
    fileName: string | null,
    baseSavedAt: string | null,
    baseSharedAt?: string | null,
  ): Promise<ChecklistSaveResult> {
    const company = companyKey.of(row);
    if (!company) return { ok: false, message: companyKey.missing };
    const r = await call(
      api,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [companyKey.name]: company, answers, baseSavedAt, ...(baseSharedAt !== undefined ? { baseSharedAt } : {}), ...(fileName ? { fileName } : {}) }),
      },
      WRITE_TIMEOUT_MS,
      unwrap,
    );
    if ("message" in r) return r;
    const { res, body } = r;
    if (res.ok && body?.ok === true) {
      const saved = body.saved;
      if (isChecklistSaved(saved)) return { ok: true, saved };
    }
    return failureOf(res, body);
  }

  async function readChecklistFile(row: Record<string, unknown>, base64: string): Promise<ChecklistReadResult> {
    const company = companyKey.of(row);
    if (!company) return { ok: false, message: companyKey.missing };
    const r = await call(
      `${api}/read`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [companyKey.name]: company, base64 }) },
      READ_TIMEOUT_MS,
      unwrap,
    );
    if ("message" in r) return r;
    const { res, body } = r;
    if (res.ok && body?.ok === true) {
      const answers = parseChecklistAnswers(body.answers);
      if (answers) return { ok: true, answers };
    }
    return failureOf(res, body);
  }

  /** 질문지 PDF 또는 인쇄용 PNG 바이너리를 받는다(저장 전 답 그대로 · 빈 질문지 가능). */
  async function fetchChecklistSheet(
    row: Record<string, unknown>,
    answers: ChecklistAnswers | null,
    companyName: string | undefined,
    format: "pdf" | "png",
  ): Promise<ChecklistSheetResult> {
    const company = companyKey.of(row);
    if (!company) return { ok: false, message: companyKey.missing };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PDF_TIMEOUT_MS);
    try {
      const res = await fetch(`${api}/pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          [companyKey.name]: company,
          answers,
          format,
          ...(companyName ? { companyName } : {}),
        }),
        cache: "no-store",
        signal: controller.signal,
      });
      if (res.ok) {
        const ct = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
        const want = format === "png" ? "image/png" : "application/pdf";
        if (ct === want) {
          const blob = await res.blob();
          if (blob.size > 0) return { ok: true, blob };
        }
        return { ok: false, message: PDF_FAILED };
      }
      const body: unknown = await res.json().catch(() => null);
      return failureOf(res, isRecord(body) ? unwrap(body) : null, PDF_FAILED);
    } catch (e) {
      return { ok: false, message: e instanceof Error && e.name === "AbortError" ? TIMEOUT_MESSAGE : PDF_FAILED };
    } finally {
      clearTimeout(timer);
    }
  }

  return { biznoOfRow, loadChecklist, saveChecklist, readChecklistFile, fetchChecklistSheet };
}
