// 여러 줄 질문(rows, 정책자금)의 폼 조작과 줄 ↔ 저장 값 변환(순수 모듈, React 없음).
// 폼의 줄은 모든 칸을 글자로 둔다 — 빈칸 "", 월은 화면에 적은 그대로("2023-5").
// form-state 가 이 파일의 함수를 값으로 가져오므로, 이 파일은 form-state 를 타입으로만 가져온다(순환 방지).
import { isRecord } from "./guards";
import type { ChecklistForm } from "./form-state";
import type {
  ChecklistFieldError,
  ChecklistKind,
  ChecklistQuestion,
  ChecklistRow,
  ChecklistRowField,
  ChecklistRowValue,
  ChecklistSpec,
  ChecklistValue,
} from "./types";

/** 폼의 한 줄 — 칸 id → 글자. */
export type FormRow = Record<string, string>;
/** 줄 조작에 필요한 칸(list·fields)이 모두 있는 여러 줄 질문. */
export type RowsQuestion = ChecklistQuestion & { list: string; fields: ChecklistRowField[] };
/** 글자 하나를 저장 값으로 바꾼 결과 — 틀렸으면 error 에 쉬운 글이 있다. */
export type ParsedText = { value: ChecklistValue; error?: string };
/** 여러 줄 한 칸의 글자를 저장 값으로 바꾼 결과(many 배열 포함). */
type ParsedRowField = { value: ChecklistRowValue; error?: string };

const MSG_MONTH = "년은 네 자리, 월은 1~12로 적어 주세요.";
const MSG_NUMBER = "숫자로 적어 주세요.";
/** 글 칸(text)에 적을 수 있는 글자 수 — 리포트 앱 검사와 같다. */
export const FREE_TEXT_MAX = 40;
const MSG_TEXT_LONG = `${FREE_TEXT_MAX}자까지만 적어 주세요.`;
const HIDDEN_CHARS = /[\p{Cc}\p{Cf}]/gu;

export function isRowsQuestion(q: ChecklistQuestion): q is RowsQuestion {
  return q.type === "rows" && typeof q.list === "string" && Array.isArray(q.fields);
}

export function rowsQuestions(spec: ChecklistSpec): RowsQuestion[] {
  return spec.groups.flatMap((g) => g.questions).filter(isRowsQuestion);
}

/** 줄 안 칸의 오류 이름 — 서버와 같이 줄 번호를 0부터 센다. */
export function rowErrorKey(q: ChecklistQuestion, index: number, fieldId: string): string {
  return `${q.list ?? q.id}.${index}.${fieldId}`;
}

/** 오류 이름이 이 질문지 여러 줄 질문의 `<list>.<줄 번호>.<정본에 있는 칸>` 인가. */
export function isRowErrorField(rowQuestions: readonly RowsQuestion[], field: string): boolean {
  return rowQuestions.some((q) => {
    if (!field.startsWith(`${q.list}.`)) return false;
    const m = /^(\d+)\.(.+)$/.exec(field.slice(q.list.length + 1));
    return m !== null && q.fields.some((f) => f.id === m[2]);
  });
}

/** 빈 줄 — 모든 칸이 공백뿐이다. */
export function isBlankFormRow(q: RowsQuestion, row: FormRow): boolean {
  return q.fields.every((f) => (row[f.id] ?? "").trim() === "");
}

// ---- 폼 조작 ----------------------------------------------------------------

function withRows(form: ChecklistForm, list: string, lines: FormRow[]): ChecklistForm {
  return { ...form, rows: { ...form.rows, [list]: lines } };
}

function isIndex(lines: readonly unknown[], i: number): boolean {
  return Number.isInteger(i) && i >= 0 && i < lines.length;
}

/** 줄 하나의 칸 하나를 바꾼다. 없는 줄·칸이거나 바뀐 것이 없으면 같은 폼을 돌려준다. */
function editRow(
  form: ChecklistForm,
  q: ChecklistQuestion,
  i: number,
  fieldId: string,
  next: (cur: string, field: ChecklistRowField) => string,
): ChecklistForm {
  if (!isRowsQuestion(q)) return form;
  const lines = form.rows?.[q.list] ?? [];
  const field = q.fields.find((f) => f.id === fieldId);
  if (!field || !isIndex(lines, i)) return form;
  const cur = lines[i][fieldId] ?? "";
  const text = next(cur, field);
  if (text === cur) return form;
  return withRows(form, q.list, lines.map((line, k) => (k === i ? { ...line, [fieldId]: text } : line)));
}

/** 앞 질문의 답이 조건(when)과 맞아 보이는 질문인가 — 조건이 없으면 늘 보인다. 숨은 질문의 줄은 폼에는 남기되 화면·저장에서 뺀다. */
export function isQuestionShown(q: ChecklistQuestion, form: ChecklistForm): boolean {
  return !q.when || form.values[q.when.cell] === q.when.value;
}

/** 빈 줄을 하나 더한다(maxRows 까지). */
export function addRow(form: ChecklistForm, q: ChecklistQuestion): ChecklistForm {
  if (!isRowsQuestion(q)) return form;
  const lines = form.rows?.[q.list] ?? [];
  if (lines.length >= (q.maxRows ?? Infinity)) return form;
  const blank: FormRow = Object.fromEntries(q.fields.map((f) => [f.id, ""]));
  return withRows(form, q.list, [...lines, blank]);
}

/**
 * 이 질문(answered)에서 답을 고른 뒤 — 그 답으로 펼쳐진 이어지는 여러 줄 질문에 줄이 하나도 없으면 빈 줄 하나를 더한다(「예」를 누르는 순간).
 * 숨어 있던 줄이 남아 있으면 그대로 되살리므로 더하지 않는다.
 */
export function openWhenRows(spec: ChecklistSpec, form: ChecklistForm, answered: ChecklistQuestion): ChecklistForm {
  return rowsQuestions(spec).reduce(
    (f, w) => (w.when && answered.cells.includes(w.when.cell) && isQuestionShown(w, f) && (f.rows?.[w.list] ?? []).length === 0 ? addRow(f, w) : f),
    form,
  );
}

/** 아직 답이 없는 질문지에 미리 펼쳐 두는 빈 줄(blankRows 개). */
export function blankFormRows(q: RowsQuestion): FormRow[] {
  return Array.from({ length: q.blankRows ?? 0 }, () => Object.fromEntries(q.fields.map((f) => [f.id, ""])));
}

/** 줄을 지운다. 빈 줄을 미리 펼치는 질문(blankRows)은 마지막 줄을 지우면 빈 줄 하나를 다시 둔다(승인 시안과 같다). */
export function removeRow(form: ChecklistForm, q: ChecklistQuestion, i: number): ChecklistForm {
  if (!isRowsQuestion(q)) return form;
  const lines = form.rows?.[q.list] ?? [];
  if (!isIndex(lines, i)) return form;
  const kept = lines.filter((_, k) => k !== i);
  return withRows(form, q.list, kept.length === 0 && (q.blankRows ?? 0) > 0 ? blankFormRows(q).slice(0, 1) : kept);
}

export function setRowText(form: ChecklistForm, q: ChecklistQuestion, i: number, fieldId: string, text: string): ChecklistForm {
  return editRow(form, q, i, fieldId, () => text);
}

/** 여러 줄 many 칸의 쉼표 구분 글자를 값 배열로 나눈다. */
export function splitManyValues(text: string): string[] {
  return text
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/** 선택지 고르기 — one 칸·int 특수선택 칸(거의 그대로·모름) 모두 같은 값을 다시 누르면 비운다. */
export function pickRowOption(form: ChecklistForm, q: ChecklistQuestion, i: number, fieldId: string, value: string): ChecklistForm {
  return editRow(form, q, i, fieldId, (cur, field) => {
    if (field.type === "one") return cur === value ? "" : value;
    if (field.type === "int" && (field.options ?? []).some((o) => o.value === value)) {
      return cur === value ? "" : value;
    }
    return cur;
  });
}

/** 여러 줄 many 칸 토글 — alone 선택지(모름 등)와 일반 선택지를 상호 배타로 유지한다. */
export function toggleRowMany(form: ChecklistForm, q: ChecklistQuestion, i: number, fieldId: string, value: string): ChecklistForm {
  return editRow(form, q, i, fieldId, (cur, field) => {
    if (field.type !== "many") return cur;
    const opts = field.options ?? [];
    const target = opts.find((o) => o.value === value);
    if (!target) return cur;
    const allowed = new Set(opts.map((o) => o.value));
    const current = splitManyValues(cur).filter((v) => allowed.has(v));
    if (current.includes(value)) {
      return current.filter((v) => v !== value).join(",");
    }
    if (target.alone) return value;
    const aloneSet = new Set(opts.filter((o) => o.alone).map((o) => o.value));
    return [...current.filter((v) => !aloneSet.has(v)), value].join(",");
  });
}

/** "2023-05" → 년 "2023"·월 "05". 적다 만 글자도 그대로 나눈다. */
export function splitMonth(text: string): { year: string; month: string } {
  const dash = text.indexOf("-");
  return dash < 0 ? { year: text, month: "" } : { year: text.slice(0, dash), month: text.slice(dash + 1) };
}

/** 년·월 글자를 한 글자로 묶는다 — 월이 비면 해만. */
export function joinMonth(year: string, month: string): string {
  return month === "" ? year : `${year}-${month}`;
}

/**
 * 아무것도 안 적은 줄을 버린다. 버릴 것이 없으면 같은 폼을 돌려준다.
 * 빈 줄을 미리 펼치는 질문(blankRows)은 화면의 줄을 그대로 둔다 — 승인 시안 2판은 저장해도 화면 줄이 그대로이고
 * 저장본에서만 빈 줄이 빠진다. 그 질문의 서버 오류 줄 번호는 screenRowErrors 가 화면 줄 번호로 바꾼다.
 */
export function dropBlankRows(spec: ChecklistSpec, form: ChecklistForm): ChecklistForm {
  if (!form.rows) return form;
  const rows = { ...form.rows };
  let changed = false;
  for (const q of rowsQuestions(spec)) {
    const lines = rows[q.list];
    if (!lines || (q.blankRows ?? 0) > 0) continue;
    const kept = lines.filter((line) => !isBlankFormRow(q, line));
    if (kept.length !== lines.length) {
      rows[q.list] = kept;
      changed = true;
    }
  }
  return changed ? { ...form, rows } : form;
}

/**
 * 서버 오류의 줄 번호(빈 줄을 버린 저장본 기준)를 화면 줄 번호로 바꾼다 — 빈 줄을 화면에 남기는 질문(blankRows)만.
 * 저장본 k번째 줄 = 화면에서 k번째로 적은 줄. 맞는 줄이 없으면 그대로 둔다.
 */
export function screenRowErrors(
  spec: ChecklistSpec,
  form: ChecklistForm,
  errors: ChecklistFieldError[] | undefined,
): ChecklistFieldError[] | undefined {
  const kept = rowsQuestions(spec).filter((q) => (q.blankRows ?? 0) > 0);
  if (!errors || kept.length === 0) return errors;
  return errors.map((e) => {
    for (const q of kept) {
      const m = e.field.startsWith(`${q.list}.`) ? /^(\d+)\.(.+)$/.exec(e.field.slice(q.list.length + 1)) : null;
      if (!m) continue;
      const filled = (form.rows?.[q.list] ?? []).flatMap((line, i) => (isBlankFormRow(q, line) ? [] : [i]));
      const at = filled[Number(m[1])];
      return at === undefined ? e : { ...e, field: rowErrorKey(q, at, m[2]) };
    }
    return e;
  });
}

// ---- 답 ↔ 폼 줄 변환 ------------------------------------------------------------

/** 구 v2 월 표기("2023년 5월", "23년 5월", "23.05", "202305" 등)를 "YYYY-MM" 또는 "YYYY"로 정규화한다. */
function normalizeLegacyMonth(raw: string): string {
  const s = raw.trim();
  if (/^(?:19|20)\d\d(?:-\d{1,2})?$/.test(s)) return s;
  const compact = /^((?:19|20)\d\d)(\d{2})$/.exec(s);
  if (compact) {
    const mo = Number(compact[2]);
    if (mo >= 1 && mo <= 12) return `${compact[1]}-${compact[2]}`;
  }
  const m4 = /^((?:19|20)\d\d)\s*(?:년|[./-])\s*(\d{1,2})(?!\d)\s*월?$/.exec(s);
  if (m4) {
    const mo = Number(m4[2]);
    if (mo >= 1 && mo <= 12) return `${m4[1]}-${String(mo).padStart(2, "0")}`;
  }
  const m2 = /^(\d{2})\s*(?:년|[./-])\s*(\d{1,2})(?!\d)\s*월?$/.exec(s);
  if (m2) {
    const mo = Number(m2[2]);
    if (mo >= 1 && mo <= 12) return `20${m2[1]}-${String(mo).padStart(2, "0")}`;
  }
  const y = /^((?:19|20)\d\d)\s*년?$/.exec(s);
  return y ? y[1] : s;
}

function textOfStored(f: ChecklistRowField, v: unknown): string {
  if (f.type === "text") return typeof v === "string" ? v : "";
  if (f.type === "one") {
    if (typeof v !== "string") return "";
    const opts = f.options ?? [];
    if (opts.some((o) => o.value === v)) return v;
    // 구 v2 저장본 호환: 한글 라벨("대표님"·"회사") 및 자유입력("대표"·"개인"·"법인"·"대표자")도 value 로 복원한다.
    const byLabel = opts.find((o) => o.label === v);
    if (byLabel) return byLabel.value;
    if (f.id === "who") {
      if (/대표|개인/.test(v) && opts.some((o) => o.value === "owner")) return "owner";
      if (/회사|법인/.test(v) && opts.some((o) => o.value === "company")) return "company";
    }
    return "";
  }
  if (f.type === "many") {
    const allowed = new Set((f.options ?? []).map((o) => o.value));
    if (Array.isArray(v)) return v.filter((x): x is string => typeof x === "string" && allowed.has(x)).join(",");
    if (typeof v === "string") return splitManyValues(v).filter((x) => allowed.has(x)).join(",");
    return "";
  }
  if (f.type === "int") {
    if (typeof v === "number" && Number.isInteger(v)) return String(v);
    if (typeof v === "string" && (f.options ?? []).some((o) => o.value === v)) return v;
    return "";
  }
  return typeof v === "string" ? normalizeLegacyMonth(v) : "";
}

/** 저장된 줄 하나 → 폼 글자. 정본에 있는 칸만 읽고, 선택지에 없는 값은 빈칸이다. */
export function formRowFromAnswer(q: RowsQuestion, saved: Record<string, unknown>): FormRow {
  return Object.fromEntries(q.fields.map((f) => [f.id, textOfStored(f, saved[f.id])]));
}

/** 임시 저장(draft)의 줄 하나 → 정본의 칸만 남긴 폼 줄. 글자가 아니거나 빠진 칸은 빈칸이다. */
export function cleanFormRow(q: RowsQuestion, raw: unknown): FormRow {
  const src = isRecord(raw) ? raw : {};
  return Object.fromEntries(
    q.fields.map((f) => {
      const v = src[f.id];
      return [f.id, typeof v === "string" ? v : ""];
    }),
  );
}

/** 질문지의 여러 줄 질문마다 만든 폼 줄 — 여러 줄 질문이 없으면 undefined(폼에 rows 칸 자체를 두지 않는다). */
export function buildFormRows(spec: ChecklistSpec, pick: (q: RowsQuestion) => FormRow[]): Record<string, FormRow[]> | undefined {
  const qs = rowsQuestions(spec);
  return qs.length > 0 ? Object.fromEntries(qs.map((q) => [q.list, pick(q)])) : undefined;
}

/** 저장된 줄 목록 → 폼 줄 목록. 줄(객체)만 읽고 maxRows 까지만 가져온다. */
export function formRowsFromAnswers(q: RowsQuestion, saved: unknown): FormRow[] {
  return Array.isArray(saved) ? saved.filter(isRecord).slice(0, q.maxRows).map((line) => formRowFromAnswer(q, line)) : [];
}

/** 임시 저장(draft)의 줄 목록 → 정본의 칸만 남긴 폼 줄 목록. 목록이 아니면 빈 목록이다. */
export function cleanFormRows(q: RowsQuestion, raw: unknown): FormRow[] {
  return Array.isArray(raw) ? raw.map((line) => cleanFormRow(q, line)) : [];
}

/**
 * 숫자 칸에 적거나 붙여 넣은 글 — 쉼표와 빈칸만 뺀다. 숫자 아닌 글자가 섞이면 적은 글을 그대로 돌려준다.
 * 글자만 걸러 내면 「1억 500만원」이 1500 으로, 「3250.5」가 32505 로 조용히 저장된다. 그대로 두면 저장 때 빨간 글로 알린다.
 */
export function cleanCountText(text: string): string {
  const bare = text.replace(/[,\s]/g, "");
  return /^\d*$/.test(bare) ? bare : text;
}

/** 숫자 칸 글자 → 정수. 범위 오류 글은 종류마다 다르다(기업인증 "0~999 사이", 정책자금 "0에서 999 사이"). */
export function parseCountText(text: string, spec: { min?: number; max?: number }, kind: ChecklistKind): ParsedText {
  const n = /^\d+$/.test(text) ? Number(text) : NaN;
  if (Number.isInteger(n) && (spec.min === undefined || n >= spec.min) && (spec.max === undefined || n <= spec.max)) {
    return { value: n };
  }
  if (spec.min === undefined || spec.max === undefined) return { value: null, error: MSG_NUMBER };
  const range = kind === "cert" ? `${spec.min}~${spec.max}` : `${spec.min}에서 ${spec.max}`;
  return { value: null, error: `${range} 사이 숫자로 적어 주세요.` };
}

/**
 * 월 글자 → 저장 값. 두 자리 월("2023-05")로 맞추고, 월을 비우면 해만("2023") 담는다.
 * 승인 시안(노션 NO.1003) 그대로 년은 1900~2099, 월은 1~12만 본다 — 앞으로의 달은 막지 않는다.
 */
function parseMonth(text: string): ParsedText {
  const m = /^((?:19|20)\d\d)(?:-(\d{1,2}))?$/.exec(text);
  const month = m && m[2] !== undefined ? Number(m[2]) : null;
  if (!m || (month !== null && (month < 1 || month > 12))) return { value: null, error: MSG_MONTH };
  return { value: month === null ? m[1] : `${m[1]}-${String(month).padStart(2, "0")}` };
}

/**
 * 글 칸(text) 글자 → 저장 값. 리포트 앱처럼 모양을 맞추고(NFKC) 숨은 글자를 빼고 빈칸을 하나로 줄인 뒤 40자까지만 받는다.
 * 비면 null.
 */
export function parseFreeText(raw: string): ParsedText {
  const text = raw
    .normalize("NFKC")
    .replace(HIDDEN_CHARS, (c) => (/[\t\n\v\f\r\u0085]/.test(c) ? " " : ""))
    .replace(/\s+/g, " ")
    .trim();
  if (text === "") return { value: null };
  return Array.from(text).length > FREE_TEXT_MAX ? { value: null, error: MSG_TEXT_LONG } : { value: text };
}

function parseField(f: ChecklistRowField, raw: string): ParsedRowField {
  if (f.type === "text") {
    const parsed = parseFreeText(raw);
    if (parsed.error === undefined && typeof parsed.value === "string" && f.maxLength !== undefined && Array.from(parsed.value).length > f.maxLength) {
      return { value: null, error: `${f.maxLength}자까지만 적어 주세요.` };
    }
    return parsed;
  }
  const text = raw.replace(/\s+/g, " ").trim();
  if (text === "") return { value: null };
  if (f.type === "one") return { value: (f.options ?? []).some((o) => o.value === text) ? text : null };
  if (f.type === "many") {
    const opts = f.options ?? [];
    const allowed = new Set(opts.map((o) => o.value));
    const unique: string[] = [];
    for (const v of splitManyValues(text)) {
      if (allowed.has(v) && !unique.includes(v)) unique.push(v);
    }
    const aloneSet = new Set(opts.filter((o) => o.alone).map((o) => o.value));
    const aloneCount = unique.filter((v) => aloneSet.has(v)).length;
    if ((aloneCount > 0 && unique.length > aloneCount) || aloneCount > 1) {
      return { value: null, error: "서로 함께 고를 수 없는 답이 선택돼 있습니다." };
    }
    return { value: unique.length > 0 ? unique : null };
  }
  if (f.type === "int") {
    if ((f.options ?? []).some((o) => o.value === text)) return { value: text };
    return parseCountText(cleanCountText(text), f, "policy-fund");
  }
  return parseMonth(text);
}

/**
 * 폼 줄 하나 → 저장 값 한 줄과 오류. 정본의 모든 칸을 담고 빈 칸은 null 이다.
 * index 는 화면의 줄 번호(0부터) — 빈 줄을 버리기 전 번호를 그대로 오류 이름에 쓴다.
 */
export function storedRowFromForm(
  q: RowsQuestion,
  line: FormRow,
  index: number,
): { row: ChecklistRow; errors: ChecklistFieldError[] } {
  const row: ChecklistRow = {};
  const errors: ChecklistFieldError[] = [];
  for (const f of q.fields) {
    const parsed = parseField(f, line[f.id] ?? "");
    row[f.id] = parsed.error === undefined ? parsed.value : null;
    if (parsed.error !== undefined) errors.push({ field: rowErrorKey(q, index, f.id), message: parsed.error });
  }
  return { row, errors };
}

/** 폼 줄 목록 → 저장 줄 목록과 오류. 빈 줄은 버리되 오류의 줄 번호는 버리기 전 화면 줄 번호를 쓴다. */
export function storedRowsFromForm(
  q: RowsQuestion,
  lines: FormRow[] | undefined,
): { rows: ChecklistRow[]; errors: ChecklistFieldError[] } {
  const rows: ChecklistRow[] = [];
  const errors: ChecklistFieldError[] = [];
  (lines ?? []).forEach((line, index) => {
    if (isBlankFormRow(q, line)) return;
    const stored = storedRowFromForm(q, line, index);
    rows.push(stored.row);
    errors.push(...stored.errors);
  });
  return { rows, errors };
}
