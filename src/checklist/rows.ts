// 여러 줄 질문(rows, 정책자금)의 폼 조작과 줄 ↔ 저장 값 변환(순수 모듈, React 없음).
// 폼의 줄은 모든 칸을 글자로 둔다 — 빈칸 "", 숫자 칸의 모름 "unknown", 월은 화면에 적은 그대로("2023-5").
// form-state 가 이 파일의 함수를 값으로 가져오므로, 이 파일은 form-state 를 타입으로만 가져온다(순환 방지).
import { isRecord } from "./guards";
import type { ChecklistForm } from "./form-state";
import type {
  ChecklistFieldError,
  ChecklistKind,
  ChecklistQuestion,
  ChecklistRow,
  ChecklistRowField,
  ChecklistSpec,
  ChecklistValue,
} from "./types";

/** 폼의 한 줄 — 칸 id → 글자. */
export type FormRow = Record<string, string>;
/** 줄 조작에 필요한 칸(list·fields)이 모두 있는 여러 줄 질문. */
export type RowsQuestion = ChecklistQuestion & { list: string; fields: ChecklistRowField[] };
/** 글자 하나를 저장 값으로 바꾼 결과 — 틀렸으면 error 에 쉬운 글이 있다. */
export type ParsedText = { value: ChecklistValue; error?: string };

const UNKNOWN = "unknown";
const TEXT_MAX = 40;
const MIN_YEAR = 1950;
const MSG_TEXT = "40자 안으로 줄여 주세요.";
const MSG_MONTH = "년은 네 자리, 월은 1~12로 적어 주세요.";
const MSG_MONTH_FUTURE = "이번 달까지만 적을 수 있습니다.";
const MSG_NUMBER = "숫자로 적어 주세요.";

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

/** 빈 줄을 하나 더한다(maxRows 까지). */
export function addRow(form: ChecklistForm, q: ChecklistQuestion): ChecklistForm {
  if (!isRowsQuestion(q)) return form;
  const lines = form.rows?.[q.list] ?? [];
  if (lines.length >= (q.maxRows ?? Infinity)) return form;
  const blank: FormRow = Object.fromEntries(q.fields.map((f) => [f.id, ""]));
  return withRows(form, q.list, [...lines, blank]);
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

/** 선택지 고르기 — 같은 값을 다시 누르면 비운다. */
export function pickRowOption(form: ChecklistForm, q: ChecklistQuestion, i: number, fieldId: string, value: string): ChecklistForm {
  return editRow(form, q, i, fieldId, (cur, field) => (field.type !== "one" ? cur : cur === value ? "" : value));
}

/** 숫자 칸의 「모름」 — 켜면 숫자를 지우고 "unknown", 끄면 빈칸. 「모름」이 없는 칸은 그대로. */
export function toggleRowUnknown(form: ChecklistForm, q: ChecklistQuestion, i: number, fieldId: string): ChecklistForm {
  return editRow(form, q, i, fieldId, (cur, field) => (field.unknown === undefined ? cur : cur === UNKNOWN ? "" : UNKNOWN));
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

function textOfStored(f: ChecklistRowField, v: unknown): string {
  if (f.type === "one") return typeof v === "string" && (f.options ?? []).some((o) => o.value === v) ? v : "";
  if (f.type === "int") {
    if (typeof v === "number" && Number.isInteger(v)) return String(v);
    return v === UNKNOWN && f.unknown !== undefined ? UNKNOWN : "";
  }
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
 * 숫자 칸 글자 → 정수. 「모름」이 있는 칸의 "unknown" 은 그대로 둔다.
 * 범위 오류 글은 종류마다 다르다(기업인증 "0~999 사이", 정책자금 "0에서 999 사이").
 */
export function parseCountText(text: string, spec: { min?: number; max?: number; unknown?: string }, kind: ChecklistKind): ParsedText {
  if (spec.unknown !== undefined && text === UNKNOWN) return { value: UNKNOWN };
  const n = /^\d+$/.test(text) ? Number(text) : NaN;
  if (Number.isInteger(n) && (spec.min === undefined || n >= spec.min) && (spec.max === undefined || n <= spec.max)) {
    return { value: n };
  }
  if (spec.min === undefined || spec.max === undefined) return { value: null, error: MSG_NUMBER };
  const range = kind === "cert" ? `${spec.min}~${spec.max}` : `${spec.min}에서 ${spec.max}`;
  return { value: null, error: `${range} 사이 숫자로 적어 주세요.` };
}

/** 월 글자 → 저장 값. 두 자리 월("2023-05")로 맞추고, 월을 비우면 해만("2023") 담는다. today 는 한국 기준 YYYY-MM-DD. */
function parseMonth(text: string, today: string): ParsedText {
  const m = /^(\d{4})(?:-(\d{1,2}))?$/.exec(text);
  const thisYear = Number(today.slice(0, 4));
  const year = m ? Number(m[1]) : NaN;
  const month = m && m[2] !== undefined ? Number(m[2]) : null;
  if (!m || year < MIN_YEAR || year > thisYear || (month !== null && (month < 1 || month > 12))) {
    return { value: null, error: MSG_MONTH };
  }
  if (month !== null && year === thisYear && month > Number(today.slice(5, 7))) return { value: null, error: MSG_MONTH_FUTURE };
  return { value: month === null ? m[1] : `${m[1]}-${String(month).padStart(2, "0")}` };
}

function parseField(f: ChecklistRowField, raw: string, today: string): ParsedText {
  const text = raw.replace(/\s+/g, " ").trim();
  if (text === "") return { value: null };
  if (f.type === "one") return { value: (f.options ?? []).some((o) => o.value === text) ? text : null };
  if (f.type === "int") return parseCountText(text, f, "policy-fund");
  if (f.type === "month") return parseMonth(text, today);
  return text.length > TEXT_MAX ? { value: null, error: MSG_TEXT } : { value: text };
}

/**
 * 폼 줄 하나 → 저장 값 한 줄과 오류. 정본의 모든 칸을 담고 빈 칸은 null 이다.
 * index 는 화면의 줄 번호(0부터) — 빈 줄을 버리기 전 번호를 그대로 오류 이름에 쓴다.
 */
export function storedRowFromForm(
  q: RowsQuestion,
  line: FormRow,
  index: number,
  today: string,
): { row: ChecklistRow; errors: ChecklistFieldError[] } {
  const row: ChecklistRow = {};
  const errors: ChecklistFieldError[] = [];
  for (const f of q.fields) {
    const parsed = parseField(f, line[f.id] ?? "", today);
    row[f.id] = parsed.error === undefined ? parsed.value : null;
    if (parsed.error !== undefined) errors.push({ field: rowErrorKey(q, index, f.id), message: parsed.error });
  }
  return { row, errors };
}

/** 폼 줄 목록 → 저장 줄 목록과 오류. 빈 줄은 버리되 오류의 줄 번호는 버리기 전 화면 줄 번호를 쓴다. */
export function storedRowsFromForm(
  q: RowsQuestion,
  lines: FormRow[] | undefined,
  today: string,
): { rows: ChecklistRow[]; errors: ChecklistFieldError[] } {
  const rows: ChecklistRow[] = [];
  const errors: ChecklistFieldError[] = [];
  (lines ?? []).forEach((line, index) => {
    if (isBlankFormRow(q, line)) return;
    const stored = storedRowFromForm(q, line, index, today);
    rows.push(stored.row);
    errors.push(...stored.errors);
  });
  return { rows, errors };
}
