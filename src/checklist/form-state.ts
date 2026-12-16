// 기업인증 체크리스트(노션 NO.818) — 질문지 정본(v2) 기반 폼 상태·변환·검사(순수 모듈, React 없음).
// 화면에 질문 글·선택지 글을 하드코딩하지 않고 spec(groups·questions·options·cells)으로만 동작한다.
import type {
  ChecklistAnswers,
  ChecklistFieldError,
  ChecklistOption,
  ChecklistQuestion,
  ChecklistReportStatus,
  ChecklistSaved,
  ChecklistSpec,
  ChecklistValue,
} from "./types";

/** 올릴 엑셀 크기 한도 — 1MB. */
export const MAX_EXCEL_BYTES = 1_048_576;

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const STAFF_MAX = 40;

const MSG_CONTACT_NAME = "성명은 40자 이내로 적어 주세요.";
const MSG_POSITION = "직책은 40자 이내로 적어 주세요.";
const MSG_PHONE = "연락처는 40자 이내로 적어 주세요.";
const MSG_DATE_FUTURE = "확인 날짜가 오늘보다 뒤입니다.";
const MSG_DATE_BAD = "확인 날짜를 달력에 있는 날짜(예: 2026-12-03)로 적어 주세요.";
const MSG_MONTHS_BOTH = "년과 개월을 둘 다 적어 주세요.";
const HEADER_FIELDS = new Set<string>(["checkedAt", "staff", "contactName", "position", "phone"]);

export type ChecklistForm = {
  /** YYYY-MM-DD 또는 빈칸 */
  checkedAt: string;
  staff: string;
  contactName: string;
  position: string;
  phone: string;
  /** 정본에 있는 칸 id 별 값(one/many/months-alone) */
  values: Record<string, ChecklistValue>;
  /** int 질문 칸 — 입력한 글자 그대로 */
  intText: Record<string, string>;
  /** months 질문 칸 — 년·개월 입력 글자 그대로 */
  ymText: Record<string, { years: string; months: string }>;
};

export type AnswersFromFormResult =
  | { ok: true; answers: ChecklistAnswers }
  | { ok: false; fieldErrors: ChecklistFieldError[] };

/** 한국 시간 기준 오늘 날짜(YYYY-MM-DD). */
export function todayKst(now: Date = new Date()): string {
  return new Date(now.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

function isCalendarDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === s;
}

export function allQuestions(spec: ChecklistSpec): ChecklistQuestion[] {
  return spec.groups.flatMap((g) => g.questions);
}

/** 선택지가 현재 폼 상태에서 켜져 있는가 — set 의 모든 칸이 값과 같아야 켜짐. */
export function isOptionSelected(opt: ChecklistOption, form: ChecklistForm): boolean {
  const entries = Object.entries(opt.set);
  return entries.length > 0 && entries.every(([k, v]) => form.values[k] === v);
}

/** 저장된 답(없으면 null)으로 폼 상태를 만든다. 정본에 없는 옛 칸 값은 버린다. */
export function formFromAnswers(spec: ChecklistSpec, answers: ChecklistAnswers | null, now: Date = new Date()): ChecklistForm {
  const srcValues: Record<string, ChecklistValue> = answers && typeof answers.values === "object" && answers.values ? answers.values : {};
  const values: Record<string, ChecklistValue> = {};
  const intText: Record<string, string> = {};
  const ymText: Record<string, { years: string; months: string }> = {};

  for (const c of spec.cells) {
    const raw = srcValues[c.id];
    values[c.id] = raw === undefined ? null : raw;
  }

  // v1 저장본 호환: 체납 두 칸이 부분 입력(예 아님·둘 다 아니오 아님·하나라도 채움)이면 모름으로 맞춘다
  if (answers?.version === "cert-checklist-v1" && "arrears.localTax" in values && "arrears.socialIns" in values) {
    const lt = values["arrears.localTax"];
    const si = values["arrears.socialIns"];
    if (lt !== "yes" && si !== "yes" && !(lt === "no" && si === "no") && (lt !== null || si !== null)) {
      values["arrears.localTax"] = "unknown";
      values["arrears.socialIns"] = "unknown";
    }
  }

  for (const q of allQuestions(spec)) {
    if (q.type === "int") {
      const id = q.cells[0];
      const v = values[id];
      intText[id] = typeof v === "number" && Number.isInteger(v) ? String(v) : "";
      values[id] = typeof v === "number" && Number.isInteger(v) ? v : null;
    } else if (q.type === "months") {
      const id = q.cells[0];
      const v = values[id];
      if (typeof v === "number" && Number.isInteger(v) && v > 0) {
        ymText[id] = { years: String(Math.floor(v / 12)), months: String(v % 12) };
      } else if (v === 0) {
        ymText[id] = { years: "", months: "" };
        values[id] = 0;
      } else {
        ymText[id] = { years: "", months: "" };
        values[id] = null;
      }
    }
  }

  const hasDateHeader = spec.header.some((h) => h.id === "checkedAt");
  return {
    checkedAt: hasDateHeader ? (answers ? (typeof answers.checkedAt === "string" ? answers.checkedAt : "") : todayKst(now)) : "",
    staff: answers && typeof answers.staff === "string" ? answers.staff : "",
    contactName: answers && typeof answers.contactName === "string" ? answers.contactName : "",
    position: answers && typeof answers.position === "string" ? answers.position : "",
    phone: answers && typeof answers.phone === "string" ? answers.phone : "",
    values,
    intText,
    ymText,
  };
}

/** 임시 저장(draft) 복원 시 정본에 없는 옛 칸 값을 제거하고 누락된 새 칸을 빈 값으로 채운다. */
export function sanitizeFormForSpec(spec: ChecklistSpec, raw: ChecklistForm): ChecklistForm {
  const values: Record<string, ChecklistValue> = {};
  const intText: Record<string, string> = {};
  const ymText: Record<string, { years: string; months: string }> = {};

  const rawValues = raw && typeof raw.values === "object" && raw.values ? raw.values : {};
  const rawInt = raw && typeof raw.intText === "object" && raw.intText ? raw.intText : {};
  const rawYm = raw && typeof raw.ymText === "object" && raw.ymText ? raw.ymText : {};

  for (const c of spec.cells) {
    const v = rawValues[c.id];
    values[c.id] = v === undefined ? null : v;
  }
  for (const q of allQuestions(spec)) {
    if (q.type === "int") {
      const id = q.cells[0];
      intText[id] = typeof rawInt[id] === "string" ? rawInt[id] : "";
    } else if (q.type === "months") {
      const id = q.cells[0];
      const cur = rawYm[id];
      ymText[id] = {
        years: cur && typeof cur.years === "string" ? cur.years : "",
        months: cur && typeof cur.months === "string" ? cur.months : "",
      };
    }
  }
  const hasDateHeader = spec.header.some((h) => h.id === "checkedAt");
  return {
    checkedAt: hasDateHeader && typeof raw.checkedAt === "string" ? raw.checkedAt : "",
    staff: typeof raw.staff === "string" ? raw.staff : "",
    contactName: typeof raw.contactName === "string" ? raw.contactName : "",
    position: typeof raw.position === "string" ? raw.position : "",
    phone: typeof raw.phone === "string" ? raw.phone : "",
    values,
    intText,
    ymText,
  };
}

/** one 질문 선택 — 고르면 그 질문의 칸을 모두 비우고 set 을 넣는다. 같은 걸 다시 누르면 비운다. */
export function pickOne(form: ChecklistForm, q: ChecklistQuestion, opt: ChecklistOption): ChecklistForm {
  const was = isOptionSelected(opt, form);
  const next = { ...form.values };
  for (const cid of q.cells) next[cid] = null;
  if (!was) {
    for (const [k, v] of Object.entries(opt.set)) next[k] = v;
  }
  return { ...form, values: next };
}

/**
 * many 질문 토글:
 * - 이미 켜져 있으면 그 선택지 set 칸을 null.
 * - alone 을 켜면 그 질문 칸을 모두 비우고 set.
 * - 보통 선택지를 켜면 먼저 「어느 보통 선택지에도 맞지 않는 칸」을 비우고 set.
 */
export function toggleMany(form: ChecklistForm, q: ChecklistQuestion, opt: ChecklistOption): ChecklistForm {
  const was = isOptionSelected(opt, form);
  const next = { ...form.values };
  const normalOpts = (q.options ?? []).filter((o) => !o.alone);
  const clearStaleSiblings = () => {
    for (const cid of q.cells) {
      const curVal = next[cid];
      if (curVal === null || curVal === undefined) continue;
      const fitsAnyNormal = normalOpts.some((o) => Object.prototype.hasOwnProperty.call(o.set, cid) && o.set[cid] === curVal);
      if (!fitsAnyNormal) next[cid] = null;
    }
  };
  if (was) {
    for (const k of Object.keys(opt.set)) next[k] = null;
    if (!opt.alone) clearStaleSiblings();
    return { ...form, values: next };
  }
  if (opt.alone) {
    for (const cid of q.cells) next[cid] = null;
    for (const [k, v] of Object.entries(opt.set)) next[k] = v;
    return { ...form, values: next };
  }
  clearStaleSiblings();
  for (const [k, v] of Object.entries(opt.set)) next[k] = v;
  return { ...form, values: next };
}

/** int 질문 입력 글자 바꾸기(검사는 저장·PDF 때). */
export function setIntText(form: ChecklistForm, cellId: string, text: string): ChecklistForm {
  return { ...form, intText: { ...form.intText, [cellId]: text } };
}

/** months 질문의 년/개월 입력 — 숫자를 적으면 alone 선택지(복무 안 함 = 0)가 꺼진다. */
export function setMonthsText(form: ChecklistForm, cellId: string, part: "years" | "months", text: string): ChecklistForm {
  const cur = form.ymText[cellId] ?? { years: "", months: "" };
  const nextYm = { ...cur, [part]: text };
  const hasAny = nextYm.years.trim() !== "" || nextYm.months.trim() !== "";
  const nextValues = hasAny ? { ...form.values, [cellId]: null } : form.values;
  return { ...form, values: nextValues, ymText: { ...form.ymText, [cellId]: nextYm } };
}

/** months 질문의 alone 선택지(복무 안 함) 토글 — 켜면 년·개월 글을 비우고 0. */
export function toggleMonthsOption(form: ChecklistForm, cellId: string, opt: ChecklistOption): ChecklistForm {
  const was = isOptionSelected(opt, form);
  if (was) {
    return { ...form, values: { ...form.values, [cellId]: null } };
  }
  const nextValues = { ...form.values };
  for (const [k, v] of Object.entries(opt.set)) nextValues[k] = v;
  return {
    ...form,
    values: nextValues,
    ymText: { ...form.ymText, [cellId]: { years: "", months: "" } },
  };
}

/** 폼 → 답 묶음. 정본에 있는 칸만 담는다. 틀린 칸이 있으면 칸별 오류를 한꺼번에 돌려준다. */
export function answersFromForm(spec: ChecklistSpec, form: ChecklistForm, now: Date = new Date()): AnswersFromFormResult {
  const errors: ChecklistFieldError[] = [];
  const today = todayKst(now);

  const hasDateHeader = spec.header.some((h) => h.id === "checkedAt");
  let checkedAt: string | null = null;
  if (hasDateHeader) {
    const checkedAtText = form.checkedAt.trim();
    if (checkedAtText) {
      if (!isCalendarDate(checkedAtText)) errors.push({ field: "checkedAt", message: MSG_DATE_BAD });
      else if (checkedAtText > today) errors.push({ field: "checkedAt", message: MSG_DATE_FUTURE });
      else checkedAt = checkedAtText;
    }
  }

  const staffLabel = spec.header.find((h) => h.id === "staff")?.label ?? "사무장";
  const staffText = form.staff.trim();
  if (staffText.length > STAFF_MAX) errors.push({ field: "staff", message: `${staffLabel} 이름은 ${STAFF_MAX}자 이내로 적어 주세요.` });
  const staff = staffText ? staffText : null;

  const contactNameText = (form.contactName ?? "").trim();
  if (contactNameText.length > STAFF_MAX) errors.push({ field: "contactName", message: MSG_CONTACT_NAME });
  const contactName = contactNameText ? contactNameText : null;

  const positionText = (form.position ?? "").trim();
  if (positionText.length > STAFF_MAX) errors.push({ field: "position", message: MSG_POSITION });
  const position = positionText ? positionText : null;

  const phoneText = (form.phone ?? "").trim();
  if (phoneText.length > STAFF_MAX) errors.push({ field: "phone", message: MSG_PHONE });
  const phone = phoneText ? phoneText : null;

  const values: Record<string, ChecklistValue> = {};
  for (const c of spec.cells) {
    const v = form.values[c.id];
    values[c.id] = v === undefined ? null : v;
  }

  for (const q of allQuestions(spec)) {
    if (q.type === "int") {
      const id = q.cells[0];
      const raw = (form.intText[id] ?? "").trim();
      if (raw === "") {
        values[id] = null;
        continue;
      }
      const n = /^\d+$/.test(raw) ? Number(raw) : NaN;
      if (!Number.isInteger(n) || (q.min !== undefined && n < q.min) || (q.max !== undefined && n > q.max)) {
        errors.push({
          field: id,
          message: q.min !== undefined && q.max !== undefined ? `${q.min}~${q.max} 사이 숫자로 적어 주세요.` : "숫자로 적어 주세요.",
        });
        values[id] = null;
      } else {
        values[id] = n;
      }
    } else if (q.type === "months") {
      const id = q.cells[0];
      const cur = form.ymText[id] ?? { years: "", months: "" };
      const y = cur.years.trim();
      const m = cur.months.trim();
      if (y === "" && m === "") {
        values[id] = form.values[id] === 0 ? 0 : null;
        continue;
      }
      if (y === "" || m === "") {
        errors.push({ field: id, message: MSG_MONTHS_BOTH });
        values[id] = null;
        continue;
      }
      const yr = q.years ?? { min: 0, max: 10, unit: "년" };
      const mr = q.months ?? { min: 0, max: 11, unit: "개월" };
      const yn = /^\d+$/.test(y) ? Number(y) : NaN;
      const mn = /^\d+$/.test(m) ? Number(m) : NaN;
      if (!Number.isInteger(yn) || !Number.isInteger(mn) || yn < yr.min || yn > yr.max || mn < mr.min || mn > mr.max) {
        errors.push({ field: id, message: `${yr.unit}은 ${yr.min}~${yr.max}, ${mr.unit}은 ${mr.min}~${mr.max}로 적어 주세요.` });
        values[id] = null;
        continue;
      }
      // 0년 0개월 → 0 = 복무 안 함
      values[id] = yn * 12 + mn;
    } else if (q.type === "many" && q.options) {
      const matched = (opt: ChecklistOption) => {
        const entries = Object.entries(opt.set);
        return entries.length > 0 && entries.every(([k, v]) => values[k] === v);
      };
      const aloneOn = q.options.filter((o) => o.alone && matched(o));
      const normalOn = q.options.filter((o) => !o.alone && matched(o));
      if ((aloneOn.length > 0 && normalOn.length > 0) || aloneOn.length > 1) {
        errors.push({ field: q.id, message: "서로 함께 고를 수 없는 답이 선택돼 있습니다." });
      }
    }
  }

  if (errors.length > 0) return { ok: false, fieldErrors: errors };
  return {
    ok: true,
    answers: {
      version: spec.version,
      checkedAt,
      staff,
      ...(contactName !== null ? { contactName } : {}),
      ...(position !== null ? { position } : {}),
      ...(phone !== null ? { phone } : {}),
      values,
    },
  };
}

/** 답이 하나도 안 적혔는가(PDF·인쇄 때 빈 질문지로 보낼지 판단). */
export function isBlankAnswers(answers: ChecklistAnswers): boolean {
  if (
    answers.checkedAt !== null ||
    answers.staff !== null ||
    (answers.contactName ?? null) !== null ||
    (answers.position ?? null) !== null ||
    (answers.phone ?? null) !== null
  ) {
    return false;
  }
  return Object.values(answers.values).every((v) => v === null || v === undefined);
}

/** 다운로드 PDF 파일 이름: 기업인증 질문 리스트_<회사이름>_<YYYYMMDD>.pdf */
export function buildChecklistPdfFilename(companyName: string | null | undefined, now: Date = new Date()): string {
  const ymd = todayKst(now).replace(/-/g, "");
  const cleanCompany = (companyName ?? "")
    .normalize("NFKC")
    .replace(/[/\\:*?"<>|\p{Cc}]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
  return cleanCompany ? `기업인증 질문 리스트_${cleanCompany}_${ymd}.pdf` : `기업인증 질문 리스트_${ymd}.pdf`;
}

/** 서버·화면 검사 오류 → 질문/칸별 글(byField)과 전체 글(general). */
export function fieldErrorMap(
  fieldErrors: ChecklistFieldError[] | undefined,
  spec?: ChecklistSpec,
): { byField: Record<string, string>; general: string } {
  const byField: Record<string, string> = {};
  const general: string[] = [];
  const visibleHeaders = spec ? new Set<string>(spec.header.map((h) => h.id)) : HEADER_FIELDS;
  const knownFields = spec
    ? new Set<string>([...spec.cells.map((c) => c.id), ...allQuestions(spec).map((q) => q.id)])
    : null;

  for (const e of fieldErrors ?? []) {
    const perField = HEADER_FIELDS.has(e.field)
      ? visibleHeaders.has(e.field)
      : e.field === "values" || e.field === "version"
        ? false
        : knownFields
          ? knownFields.has(e.field)
          : true;
    if (perField) {
      if (!(e.field in byField)) byField[e.field] = e.message;
    } else if (!general.includes(e.message)) {
      general.push(e.message);
    }
  }
  return { byField, general: general.join(" ") };
}

/** 질문 한 줄의 오류 찾기 — 질문 id 또는 그 질문이 쓰는 칸 id 중 첫 오류. */
export function questionError(q: ChecklistQuestion, byField: Record<string, string>): string | undefined {
  if (byField[q.id]) return byField[q.id];
  for (const cid of q.cells) {
    if (byField[cid]) return byField[cid];
  }
  return undefined;
}

const REPORT_STATUS_TEXT: Record<ChecklistReportStatus, string> = {
  pending: "리포트 만드는 중",
  attached: "리포트 첨부됨",
  "no-taxbot": "택스봇 자료가 오면 만듭니다",
  busy: "택스봇 자료 받는 중 — 곧 다시 만듭니다",
  invalid: "답을 다시 확인해 주세요",
  "verify-failed": "리포트 검사에서 멈춤 — 담당자 확인 중",
  error: "리포트를 만들지 못했습니다 — 다시 저장해 주세요",
};

export function reportStatusText(status: ChecklistReportStatus): string {
  return Object.prototype.hasOwnProperty.call(REPORT_STATUS_TEXT, status)
    ? REPORT_STATUS_TEXT[status]
    : "리포트 상태를 확인하지 못했습니다";
}

export function summaryLine(saved: ChecklistSaved | null): string {
  if (!saved) return "입력하기";
  const who = typeof saved.savedBy === "string" && saved.savedBy.trim() ? saved.savedBy.trim() : "이름 없음";
  const t = Date.parse(saved.savedAt);
  const head = Number.isNaN(t)
    ? ""
    : (() => {
        const s = new Date(t + KST_OFFSET_MS).toISOString();
        return `${s.slice(5, 7)}월 ${s.slice(8, 10)}일 · `;
      })();
  return `${head}${who} 저장 · ${reportStatusText(saved.report?.status)}`;
}

/** 사진·PDF 업로드 디코드 상한(5MB) — 리포트 앱 CHECKLIST_MEDIA_MAX_BYTES 와 일치. */
export const MAX_CHECKLIST_MEDIA_BYTES = 5 * 1024 * 1024;
/** 압축 전 휴대폰 고화질 사진 허용 상한(20MB). */
const MAX_RAW_IMAGE_BYTES = 20 * 1024 * 1024;

const IMAGE_MIMES: ReadonlySet<string> = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif)$/i;
const PDF_EXT_RE = /\.pdf$/i;
const XLSX_EXT_RE = /\.xlsx$/i;
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function isChecklistImageFile(file: { name: string; type?: string }): boolean {
  const mime = (file.type ?? "").split(";")[0].trim().toLowerCase();
  return IMAGE_MIMES.has(mime) || IMAGE_EXT_RE.test(file.name);
}

/** 사진(JPG·PNG·WEBP·GIF)·PDF·엑셀(.xlsx) 업로드 파일 검사. */
export function checkChecklistUploadFile(file: { name: string; size: number; type?: string }): string | null {
  const mime = (file.type ?? "").split(";")[0].trim().toLowerCase();
  const isImage = isChecklistImageFile(file);
  const isPdf = mime === "application/pdf" || PDF_EXT_RE.test(file.name);
  const isXlsx = mime === XLSX_MIME || XLSX_EXT_RE.test(file.name);
  if (!isImage && !isPdf && !isXlsx) {
    return "사진(JPG·PNG·WEBP)·PDF 파일만 올릴 수 있습니다.";
  }
  if (file.size <= 0) return "비어 있는 파일입니다.";
  if (isXlsx && file.size > MAX_EXCEL_BYTES) return "엑셀 파일이 너무 큽니다 — 1MB 이하만 올릴 수 있습니다.";
  if (isPdf && file.size > MAX_CHECKLIST_MEDIA_BYTES) return "PDF 파일이 너무 큽니다 — 5MB 이하만 올릴 수 있습니다.";
  if (isImage && file.size > MAX_RAW_IMAGE_BYTES) return "사진 파일이 너무 큽니다 — 20MB 이하 사진만 올릴 수 있습니다.";
  return null;
}

export function checkExcelFile(file: { name: string; size: number }): string | null {
  if (!/\.xlsx$/i.test(file.name)) return "엑셀 파일(.xlsx)만 올릴 수 있습니다.";
  if (file.size <= 0) return "비어 있는 파일입니다.";
  if (file.size > MAX_EXCEL_BYTES) return "파일이 너무 큽니다 — 1MB 이하 엑셀만 올릴 수 있습니다.";
  return null;
}

/** 질문 문장에서 bold 낱말 구간을 나눠 준다(React 없는 순수 조각). */
export function splitBoldSegments(say: string, bold: readonly string[]): { text: string; strong: boolean }[] {
  const spots: [number, number][] = [];
  for (const key of bold) {
    if (!key) continue;
    const idx = say.indexOf(key);
    if (idx >= 0) spots.push([idx, idx + key.length]);
  }
  spots.sort((a, b) => a[0] - b[0]);
  const out: { text: string; strong: boolean }[] = [];
  let pos = 0;
  for (const [start, end] of spots) {
    if (start < pos) continue;
    if (start > pos) out.push({ text: say.slice(pos, start), strong: false });
    out.push({ text: say.slice(start, end), strong: true });
    pos = end;
  }
  if (pos < say.length) out.push({ text: say.slice(pos), strong: false });
  return out;
}
