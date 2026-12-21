// 여러 줄 질문(rows, 정책자금)의 폼 조작과 줄 ↔ 저장 값 변환(순수 모듈, React 없음).
// 폼의 줄은 모든 칸을 글자로 둔다 — 빈칸 "", 월은 "YYYY-MM", many(중복 선택)는 쉼표로 잇는다("credit,facility").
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
export type ParsedRowField = { value: ChecklistRowValue; error?: string };

const ROW_TEXT_MAX = 40;
const MSG_MONTH = "년은 네 자리, 월은 1~12로 적어 주세요.";
const MSG_NUMBER = "숫자로 적어 주세요.";
const MSG_TEXT_MAX = `${ROW_TEXT_MAX}자 이내로 적어 주세요.`;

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

/** 쉼표로 이어 둔 many 폼 글자를 선택 목록으로 나눈다. */
export function splitManyValues(text: string): string[] {
  if (!text) return [];
  return text.split(",").map((s) => s.trim()).filter(Boolean);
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

export function removeRow(form: ChecklistForm, q: ChecklistQuestion, i: number): ChecklistForm {
  if (!isRowsQuestion(q)) return form;
  const lines = form.rows?.[q.list] ?? [];
  if (!isIndex(lines, i)) return form;
  return withRows(form, q.list, lines.filter((_, k) => k !== i));
}

export function setRowText(form: ChecklistForm, q: ChecklistQuestion, i: number, fieldId: string, text: string): ChecklistForm {
  return editRow(form, q, i, fieldId, () => text);
}

/** 단일 선택지(one) 또는 숫자 칸 특수선택(int options: 그대로/모름) 고르기 — 같은 값을 다시 누르면 비운다. */
export function pickRowOption(form: ChecklistForm, q: ChecklistQuestion, i: number, fieldId: string, value: string): ChecklistForm {
  return editRow(form, q, i, fieldId, (cur, field) => {
    if (field.type !== "one" && !(field.type === "int" && (field.options ?? []).some((o) => o.value === value))) return cur;
    return cur === value ? "" : value;
  });
}

/** 중복 선택지(many) 토글 — alone 선택지(모름)는 다른 선택지와 배타적으로 동작한다. */
export function toggleRowMany(form: ChecklistForm, q: ChecklistQuestion, i: number, fieldId: string, value: string): ChecklistForm {
  return editRow(form, q, i, fieldId, (cur, field) => {
    if (field.type !== "many") return cur;
    const opts = field.options ?? [];
    const target = opts.find((o) => o.value === value);
    if (!target) return cur;
    const picked = splitManyValues(cur);
    if (picked.includes(value)) return picked.filter((v) => v !== value).join(",");
    if (target.alone) return value;
    const aloneVals = new Set(opts.filter((o) => o.alone).map((o) => o.value));
    return [...picked.filter((v) => !aloneVals.has(v)), value].join(",");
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

/** 아무것도 안 적은 줄을 버린다. 버릴 것이 없으면 같은 폼을 돌려준다. */
export function dropBlankRows(spec: ChecklistSpec, form: ChecklistForm): ChecklistForm {
  if (!form.rows) return form;
  const rows = { ...form.rows };
  let changed = false;
  for (const q of rowsQuestions(spec)) {
    const lines = rows[q.list];
    if (!lines) continue;
    const kept = lines.filter((line) => !isBlankFormRow(q, line));
    if (kept.length !== lines.length) {
      rows[q.list] = kept;
      changed = true;
    }
  }
  return changed ? { ...form, rows } : form;
}

// ---- 답 ↔ 폼 줄 변환 ------------------------------------------------------------

/** 구 v2 명의("대표님"/"회사")와 한글 년·월("2023년 5월") 호환 읽기. */
function normalizeLegacyMonthText(v: string): string {
  const t = v.trim();
  const mFull = /^(\d{4})\s*(?:[-./년])\s*(\d{1,2})\s*월?$/.exec(t);
  if (mFull) return `${mFull[1]}-${String(Number(mFull[2])).padStart(2, "0")}`;
  const mYear = /^(\d{4})\s*년?$/.exec(t);
  if (mYear) return mYear[1];
  return t;
}

function textOfStored(f: ChecklistRowField, v: unknown): string {
  if (f.type === "one") {
    if (typeof v !== "string") return "";
    if ((f.options ?? []).some((o) => o.value === v)) return v;
    if (f.id === "who") {
      if (/대표|개인/.test(v) && (f.options ?? []).some((o) => o.value === "owner")) return "owner";
      if (/회사|법인/.test(v) && (f.options ?? []).some((o) => o.value === "company")) return "company";
    }
    return "";
  }
  if (f.type === "many") {
    const allowed = new Set((f.options ?? []).map((o) => o.value));
    const arr = Array.isArray(v) ? v : typeof v === "string" ? splitManyValues(v) : [];
    return arr.filter((x): x is string => typeof x === "string" && allowed.has(x)).join(",");
  }
  if (f.type === "int") {
    if (typeof v === "number" && Number.isInteger(v)) return String(v);
    if (typeof v === "string" && (f.options ?? []).some((o) => o.value === v)) return v;
    return "";
  }
  if (f.type === "month") return typeof v === "string" ? normalizeLegacyMonthText(v) : "";
  return typeof v === "string" ? v : "";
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

/** 월 글자 → 저장 값("YYYY" 또는 "YYYY-MM"). */
function parseMonth(text: string): ParsedText {
  const m = /^((?:19|20)\d\d)(?:-(\d{1,2}))?$/.exec(text);
  const month = m && m[2] !== undefined ? Number(m[2]) : null;
  if (!m || (month !== null && (month < 1 || month > 12))) return { value: null, error: MSG_MONTH };
  return { value: month === null ? m[1] : `${m[1]}-${String(month).padStart(2, "0")}` };
}

function parseField(f: ChecklistRowField, raw: string): ParsedRowField {
  const text = raw.replace(/\s+/g, " ").trim();
  if (text === "") return { value: null };
  if (f.type === "text") {
    return [...text].length > ROW_TEXT_MAX ? { value: null, error: MSG_TEXT_MAX } : { value: text };
  }
  if (f.type === "one") return { value: (f.options ?? []).some((o) => o.value === text) ? text : null };
  if (f.type === "many") {
    const allowed = new Set((f.options ?? []).map((o) => o.value));
    const unique: string[] = [];
    for (const v of splitManyValues(text)) {
      if (allowed.has(v) && !unique.includes(v)) unique.push(v);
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
