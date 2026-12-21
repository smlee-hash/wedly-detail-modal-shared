// 체크리스트(노션 NO.818·NO.1003) — 질문지 정본 기반 폼 상태·변환·검사(순수 모듈, React 없음).
// 화면에 질문 글·선택지 글을 하드코딩하지 않고 spec(groups·questions·options·cells)으로만 동작한다.
// 정책자금 여러 줄 질문의 줄 조작·변환·조건부 보임은 rows.ts, 저장 요약 글은 summary.ts, 올릴 파일 검사는 upload-file.ts,
// 오류를 칸에 붙이는 글은 field-errors.ts 에 있다.
import { alignLeads, optionOn, positiveCells } from "./follow";
import { isRecord } from "./guards";
import { blankFormRows, buildFormRows, cleanFormRows, formRowsFromAnswers, isBlankFormRow, isQuestionShown, isRowsQuestion, parseCountText, parseFreeText, rowsQuestions, storedRowsFromForm, type FormRow } from "./rows";
import { todayKst } from "./summary";
import type { ChecklistAnswers, ChecklistCell, ChecklistFieldError, ChecklistOption, ChecklistOptionValue, ChecklistQuestion } from "./types";
import type { ChecklistRow, ChecklistSaved, ChecklistShared, ChecklistSpec, ChecklistValue } from "./types";

export { MAX_CHECKLIST_MEDIA_BYTES, MAX_EXCEL_BYTES, checkChecklistUploadFile, checkExcelFile, isChecklistImageFile } from "./upload-file";
export { reportStatusText, summaryLine, todayKst } from "./summary";
export { fieldErrorMap, questionError } from "./field-errors";

const STAFF_MAX = 40;

const MSG_CONTACT_NAME = "성명은 40자 이내로 적어 주세요.";
const MSG_POSITION = "직책은 40자 이내로 적어 주세요.";
const MSG_PHONE = "연락처는 40자 이내로 적어 주세요.";
const MSG_DATE_FUTURE = "확인 날짜가 오늘보다 뒤입니다.";
const MSG_DATE_BAD = "확인 날짜를 달력에 있는 날짜(예: 2026-12-03)로 적어 주세요.";
const MSG_MONTHS_BOTH = "년과 개월을 둘 다 적어 주세요.";

export type ChecklistForm = {
  /** YYYY-MM-DD 또는 빈칸 */
  checkedAt: string;
  staff: string;
  contactName: string;
  position: string;
  phone: string;
  /** 정본에 있는 칸 id 별 값(one/many/months-alone, int 의 「모름」 "unknown", text 는 적은 글자 그대로) */
  values: Record<string, ChecklistValue>;
  /** int 질문 칸 — 입력한 글자 그대로 */
  intText: Record<string, string>;
  /** months 질문 칸 — 년·개월 입력 글자 그대로 */
  ymText: Record<string, { years: string; months: string }>;
  /** 여러 줄 질문(정책자금) — list 이름 → 줄 목록(칸 id → 글자). 여러 줄 질문이 있는 질문지에만 만든다. */
  rows?: Record<string, FormRow[]>;
};

export type AnswersFromFormResult =
  | { ok: true; answers: ChecklistAnswers }
  | { ok: false; fieldErrors: ChecklistFieldError[] };

function isCalendarDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === s;
}

export function allQuestions(spec: ChecklistSpec): ChecklistQuestion[] {
  return spec.groups.flatMap((g) => g.questions);
}

/**
 * 선택(choice) 칸마다 받는 값 모음 — 그 칸을 쓰는 선택지(다른 질문의 선택지가 적는 값 포함)에 적힌 값,
 * 그리고 질문의 alsoAccept(그 질문 칸이 선택지 없이도 받는 값, 예: 다른 체크리스트의 「모름」).
 */
function optionValuesByCell(spec: ChecklistSpec): Map<string, Set<ChecklistOptionValue>> {
  const out = new Map<string, Set<ChecklistOptionValue>>();
  const add = (cid: string, v: ChecklistOptionValue) => out.set(cid, (out.get(cid) ?? new Set<ChecklistOptionValue>()).add(v));
  for (const q of allQuestions(spec)) {
    for (const opt of q.options ?? []) for (const [cid, v] of Object.entries(opt.set)) add(cid, v);
    for (const v of q.alsoAccept ?? []) for (const cid of q.cells) add(cid, v);
  }
  return out;
}

/** choice 칸은 선택지에 있는 값만 남기고 아니면 null. 다른 종류 칸은 그대로. */
function allowedValue(c: ChecklistCell, v: ChecklistValue, allowed: Map<string, Set<ChecklistOptionValue>>): ChecklistValue {
  if (c.kind !== "choice") return v;
  return v !== null && allowed.get(c.id)?.has(v) ? v : null;
}

/** 선택지가 현재 폼 상태에서 켜져 있는가 — set 의 모든 칸이 값과 같아야 켜짐. */
export function isOptionSelected(opt: ChecklistOption, form: ChecklistForm): boolean {
  return optionOn(opt, form.values);
}

/** 저장된 답(없으면 null)으로 폼 상태를 만든다. 정본에 없는 옛 칸 값은 버린다. */
export function formFromAnswers(spec: ChecklistSpec, answers: ChecklistAnswers | null, now: Date = new Date()): ChecklistForm {
  const srcValues: Record<string, ChecklistValue> = answers && typeof answers.values === "object" && answers.values ? answers.values : {};
  const values: Record<string, ChecklistValue> = {};
  const intText: Record<string, string> = {};
  const ymText: Record<string, { years: string; months: string }> = {};
  const allowed = optionValuesByCell(spec);

  for (const c of spec.cells) {
    const raw = srcValues[c.id];
    // 구 policy-fund-v2 호환: 과거 credit.overdue="yes" 저장본은 v2.2 "current" 로 매핑한다.
    const mapped =
      c.id === "credit.overdue" && raw === "yes" && !allowed.get(c.id)?.has("yes") && allowed.get(c.id)?.has("current")
        ? "current"
        : raw;
    values[c.id] = mapped === undefined ? null : allowedValue(c, mapped, allowed);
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
      const optValues = new Set((q.options ?? []).map((o) => o.set[id]).filter((x): x is ChecklistOptionValue => x !== undefined));
      if (typeof v === "number" && Number.isInteger(v)) {
        intText[id] = String(v);
        values[id] = v;
      } else if (q.unknown && v === "unknown") {
        intText[id] = "";
        values[id] = "unknown";
      } else if (v !== null && v !== undefined && optValues.has(v)) {
        intText[id] = "";
        values[id] = v;
      } else {
        intText[id] = "";
        values[id] = null;
      }
    } else if (q.type === "text") {
      const id = q.cells[0];
      const tv = values[id];
      values[id] = typeof tv === "string" && tv.trim() !== "" ? tv : null;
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

  // 아직 답이 없으면 빈 줄을 미리 펼친다. 저장한 답에 줄이 없으면 「추가」 단추만 둔다(승인 시안과 같다).
  const rows = buildFormRows(spec, (q) => (answers ? formRowsFromAnswers(q, answers.rows?.[q.list]) : blankFormRows(q)));
  // 구 v2 저장본·v2.2 호환(NO.1051): 구 v2에서는 loans 에 when 이 없어 loan.has=null 인 정상 저장본이 존재한다.
  // v1 계약(follow-lead.test.ts)은 보존하되 v2·v2.2 에서 실제 대출 줄이 있고 앞 조건이 비어 있거나 "unknown"이면(명시적 "no" 제외)
  // 앞 질문을 조건 값("yes")으로 맞춰 숨김·저장 시 삭제를 막는다.
  if (answers && rows && spec.version !== "policy-fund-v1" && answers.version !== "policy-fund-v1") {
    for (const q of rowsQuestions(spec)) {
      if (!q.when) continue;
      const lines = rows[q.list] ?? [];
      const cur = values[q.when.cell];
      if ((cur === null || cur === "unknown") && lines.some((line) => !isBlankFormRow(q, line))) {
        values[q.when.cell] = q.when.value;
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
    ...(rows ? { rows } : {}),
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
  const rawRows: Record<string, unknown> = isRecord(raw?.rows) ? raw.rows : {};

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
  // 정본의 list·칸만 남기고, 줄이 없던 옛 초안은 빈 목록으로 채운다.
  const rows = buildFormRows(spec, (q) => cleanFormRows(q, rawRows[q.list]));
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
    ...(rows ? { rows } : {}),
  };
}

/**
 * one 질문 선택 — 고르면 먼저 비우고 그 선택지의 set 을 넣는다. 같은 걸 다시 누르면 비우기만 한다.
 * 비우는 칸은 그 질문 자기 칸과, 지금 켜져 있는 선택지가 적은 칸이다(「아니오」가 여러 칸을 적었다면 그 칸들).
 * 켜진 선택지가 없으면 자기 칸만 비우므로 다른 체크리스트가 적어 둔 값은 남는다.
 */
export function pickOne(form: ChecklistForm, q: ChecklistQuestion, opt: ChecklistOption): ChecklistForm {
  const was = isOptionSelected(opt, form);
  const next = { ...form.values };
  for (const cid of q.cells) next[cid] = null;
  for (const o of q.options ?? []) {
    if (isOptionSelected(o, form)) for (const cid of Object.keys(o.set)) next[cid] = null;
  }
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
 * - 질문에 keepOthers 가 있으면(정책자금) 보통 선택지를 켜거나 꺼도 다른 칸을 지우지 않는다 — 지방세·4대보험료 답은
 *   기업인증 체크리스트와 함께 쓰므로, 여기서 한 칸을 켜다 거기 적힌 「없음」까지 지우면 안 된다.
 *   「없음」「모름」(alone)은 set 의 모든 칸이 맞아야 켜져 보이므로 다른 칸이 바뀌면 저절로 꺼진다.
 */
export function toggleMany(form: ChecklistForm, q: ChecklistQuestion, opt: ChecklistOption): ChecklistForm {
  const was = isOptionSelected(opt, form);
  const next = { ...form.values };
  const normalOpts = (q.options ?? []).filter((o) => !o.alone);
  const clearStaleSiblings = () => {
    for (const cid of q.keepOthers ? [] : q.cells) {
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

/** int 질문 입력 글자 바꾸기(검사는 저장·PDF 때). 숫자를 적으면 「모름」이나 구간 선택지가 꺼진다. */
export function setIntText(form: ChecklistForm, cellId: string, text: string): ChecklistForm {
  const cur = form.values[cellId];
  const values = typeof cur === "string" ? { ...form.values, [cellId]: null } : form.values;
  return { ...form, values, intText: { ...form.intText, [cellId]: text } };
}

/** int 질문의 구간·모름 선택지 고르기(v2.2 신용점수 4구간 등) — 켜면 숫자 글을 비우고 선택 값을 담고, 다시 누르면 비운다. */
export function pickIntOption(form: ChecklistForm, q: ChecklistQuestion, opt: ChecklistOption): ChecklistForm {
  const id = q.cells[0];
  if (id === undefined) return form;
  if (isOptionSelected(opt, form)) {
    return { ...form, values: { ...form.values, [id]: null } };
  }
  const nextValues = { ...form.values };
  for (const [k, v] of Object.entries(opt.set)) nextValues[k] = v;
  return { ...form, values: nextValues, intText: { ...form.intText, [id]: "" } };
}

/** int 질문의 「모름」 체크(정책자금) — 켜면 숫자 글을 비우고 "unknown", 끄면 빈 값. */
export function toggleIntUnknown(form: ChecklistForm, q: ChecklistQuestion): ChecklistForm {
  const id = q.cells[0];
  if (!q.unknown || id === undefined) return form;
  if (form.values[id] === "unknown") return { ...form, values: { ...form.values, [id]: null } };
  return { ...form, values: { ...form.values, [id]: "unknown" }, intText: { ...form.intText, [id]: "" } };
}

/** text 질문(밑줄 칸) 글자 바꾸기 — 적은 그대로 두고 검사·다듬기는 저장 때. */
export function setTextValue(form: ChecklistForm, cellId: string, text: string): ChecklistForm {
  return { ...form, values: { ...form.values, [cellId]: text === "" ? null : text } };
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
  if (isOptionSelected(opt, form)) return { ...form, values: { ...form.values, [cellId]: null } };
  const nextValues = { ...form.values };
  for (const [k, v] of Object.entries(opt.set)) nextValues[k] = v;
  return { ...form, values: nextValues, ymText: { ...form.ymText, [cellId]: { years: "", months: "" } } };
}

type Header = Record<"checkedAt" | "staff" | "contactName" | "position" | "phone", string | null>;

/**
 * 머리 글자 칸 — 앞뒤 공백을 떼고 40자를 넘으면 오류를 더한다. 비면 null.
 * 정책자금은 리포트 앱 검사와 같게 글 칸처럼 다듬는다(NFKC·숨은 글자·빈칸 줄이기, 40자는 글자 수로 센다).
 */
function headerText(text: string | undefined, field: string, message: string, errors: ChecklistFieldError[], policy: boolean): string | null {
  if (policy) {
    const parsed = parseFreeText(text ?? "");
    if (parsed.error !== undefined) errors.push({ field, message });
    return typeof parsed.value === "string" ? parsed.value : null;
  }
  const t = (text ?? "").trim();
  if (t.length > STAFF_MAX) errors.push({ field, message });
  return t ? t : null;
}

/** 기업인증 머리 칸 검사 — 틀린 칸은 errors 에 더하고, 비면 null. */
function headerFromForm(spec: ChecklistSpec, form: ChecklistForm, today: string, errors: ChecklistFieldError[]): Header {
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
  const policy = spec.kind === "policy-fund";
  return {
    checkedAt,
    staff: headerText(form.staff, "staff", `${staffLabel} 이름은 ${STAFF_MAX}자 이내로 적어 주세요.`, errors, policy),
    contactName: headerText(form.contactName, "contactName", MSG_CONTACT_NAME, errors, policy),
    position: headerText(form.position, "position", MSG_POSITION, errors, policy),
    phone: headerText(form.phone, "phone", MSG_PHONE, errors, policy),
  };
}

/**
 * 폼 → 답 묶음. 정본에 있는 칸만 담는다. 틀린 칸이 있으면 칸별 오류를 한꺼번에 돌려준다.
 * 정책자금은 정본 header 에 있는 머리 칸(빈칸은 null)과 {version, values, rows} 를 담고, 빈 줄은 버린다(오류의 줄 번호는 버리기 전 화면 줄 번호).
 */
export function answersFromForm(spec: ChecklistSpec, form: ChecklistForm, now: Date = new Date()): AnswersFromFormResult {
  const errors: ChecklistFieldError[] = [];
  const today = todayKst(now);
  const policy = spec.kind === "policy-fund";
  const head = headerFromForm(spec, form, today, errors);

  const values: Record<string, ChecklistValue> = {};
  const rows: Record<string, ChecklistRow[]> = {};
  for (const c of spec.cells) {
    const v = form.values[c.id];
    values[c.id] = v === undefined ? null : v;
  }

  for (const q of allQuestions(spec)) {
    if (!isQuestionShown(q, form)) {
      // 조건이 안 맞아 숨은 질문은 칸 오류를 보지 않는다. 여러 줄은 답에 싣지 않는다 — 폼에는 창이 열린 동안 남아 다시 보이면 되살아난다.
      // 여러 개 고르기는 앞 질문이 비어 있으면 켜 둔 체크를 그대로 싣는다(승인 시안 저장과 같다 — 기업인증과 함께 쓰는 답이 지워지지 않게).
      // 앞 질문이 다른 답(「아니오」)이면 「예」로 켜 둔 칸만 비운다(서버가 거절한다). 「아니오」·「모름」은 다른 체크리스트 값일 수 있어 둔다.
      if (isRowsQuestion(q)) rows[q.list] = [];
      else if (q.type === "many" && q.when && (form.values[q.when.cell] ?? null) !== null) for (const id of positiveCells(q, values)) values[id] = null;
      continue;
    }
    if (q.type === "int") {
      const id = q.cells[0];
      if (q.unknown && form.values[id] === "unknown") {
        values[id] = "unknown";
        continue;
      }
      const selectedOpt = (q.options ?? []).find((o) => isOptionSelected(o, form));
      if (selectedOpt) {
        values[id] = selectedOpt.set[id] ?? null;
        continue;
      }
      const raw = (form.intText[id] ?? "").trim();
      if (raw === "") {
        values[id] = null;
        continue;
      }
      const parsed = parseCountText(raw, q, policy ? "policy-fund" : "cert");
      if (parsed.error !== undefined) errors.push({ field: id, message: parsed.error });
      values[id] = parsed.error === undefined ? parsed.value : null;
    } else if (q.type === "text") {
      const id = q.cells[0];
      const parsed = parseFreeText(typeof form.values[id] === "string" ? form.values[id] : "");
      if (parsed.error !== undefined) errors.push({ field: id, message: parsed.error });
      values[id] = parsed.value;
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
    } else if (isRowsQuestion(q)) {
      const stored = storedRowsFromForm(q, form.rows?.[q.list]);
      rows[q.list] = stored.rows;
      errors.push(...stored.errors);
    }
  }

  if (errors.length > 0) return { ok: false, fieldErrors: errors };
  if (policy) {
    const heads = Object.fromEntries(spec.header.filter((h) => h.id !== "checkedAt").map((h) => [h.id, head[h.id]]));
    return { ok: true, answers: { version: spec.version, ...heads, values, rows } };
  }
  const { checkedAt, staff, contactName, position, phone } = head;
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

/**
 * 사진·파일에서 읽은 답을 지금 폼에 합친다(정책자금). 질문 단위로 — 파일의 답이 그 질문의 칸에 값을 하나라도 담고 있으면
 * 그 질문의 칸을 모두 파일 것으로 바꾸고, 아니면 지금 값을 둔다. 여러 줄은 파일에 줄이 하나라도 있으면 통째로 바꾼다.
 */
export function mergeAnswersIntoForm(spec: ChecklistSpec, form: ChecklistForm, answers: ChecklistAnswers, now: Date = new Date()): ChecklistForm {
  const file = formFromAnswers(spec, answers, now);
  const next: ChecklistForm = { ...form, values: { ...form.values }, intText: { ...form.intText }, ymText: { ...form.ymText } };
  for (const q of allQuestions(spec)) {
    if (q.type === "rows" || q.cells.every((id) => file.values[id] === null)) continue;
    // 파일의 답이 폼과 다르면 지금 켜진 선택지가 함께 적은 칸부터 비운다(pickOne 과 같다).
    if (q.type === "one" && q.cells.some((id) => file.values[id] !== form.values[id])) {
      for (const o of q.options ?? []) if (isOptionSelected(o, form)) for (const id of Object.keys(o.set)) next.values[id] = null;
    }
    // keepOthers 질문은 켜 둔 「예」만 파일 것으로 바꾼다 — 기업인증에 적어 둔 「없음」은 화면에 안 보이므로 지우지 않는다(toggleMany 와 같다).
    const on = q.keepOthers ? positiveCells(q, next.values) : q.cells;
    for (const id of q.cells) {
      if (file.values[id] === null && !on.includes(id)) continue;
      next.values[id] = file.values[id];
      if (id in file.intText) next.intText[id] = file.intText[id];
      if (id in file.ymText) next.ymText[id] = file.ymText[id];
    }
  }
  for (const q of rowsQuestions(spec)) {
    const lines = file.rows?.[q.list];
    if (lines && lines.length > 0) {
      next.rows = { ...next.rows, [q.list]: lines };
      // v2·v2.2 파일 채우기에서 줄이 추출됐는데 앞 조건 칸이 비어 있거나 "unknown"이면(명시적 "no" 제외) 조건 값으로 맞춘다(v1 계약은 보존).
      if (q.when && spec.version !== "policy-fund-v1" && answers.version !== "policy-fund-v1" && lines.some((line) => !isBlankFormRow(q, line))) {
        const cur = next.values[q.when.cell];
        if (cur === null || cur === "unknown") next.values[q.when.cell] = q.when.value;
      }
    }
  }
  // 머리 칸도 파일에 적힌 칸만 바꾼다(확인 날짜는 읽지 않는다).
  for (const h of spec.header) {
    if (h.id !== "checkedAt" && file[h.id].trim() !== "") next[h.id] = file[h.id];
  }
  return next;
}

/**
 * 다른 체크리스트에서 함께 쓰는 칸의 답을 폼에 덮는다. 질문지 사전에 있는 칸만 덮고, 바뀔 것이 없으면 같은 폼을 돌려준다.
 * 숫자·개월 칸은 입력 글자(intText·ymText)와 짝이라 함께 쓰는 칸이 아니므로 건드리지 않는다.
 */
export function applySharedValues(spec: ChecklistSpec, form: ChecklistForm, shared: ChecklistShared | null): ChecklistForm {
  if (!shared) return form;
  const allowed = optionValuesByCell(spec);
  const changes = spec.cells
    .filter((c) => c.kind !== "int" && c.kind !== "months" && Object.prototype.hasOwnProperty.call(shared.values, c.id))
    .map((c): [string, ChecklistValue] => [c.id, allowedValue(c, shared.values[c.id], allowed)])
    .filter(([id, v]) => form.values[id] !== v);
  if (changes.length === 0) return form;
  const next = { ...form, values: { ...form.values, ...Object.fromEntries(changes) } };
  // 값이 실제로 바뀐 칸이 있는 이어지는 질문만, 앞 질문의 답(예·아니오)을 칸 값에 맞춘다.
  return alignLeads(spec, next, changes.map(([id]) => id));
}

/**
 * 서버 기록으로 폼을 만든다. 저장 기록이 없으면 함께 쓰는 칸(shared)만 골라 둔다.
 * 저장 기록이 있으면 서버가 함께 쓰는 칸을 이미 덮어 주므로, 덮인 칸에 앞 질문의 답(예·아니오)만 맞춘다
 * (맞추지 않으면 「아니오」와 「예」로 켜진 칸이 함께 남아, 다시 저장할 때 다른 체크리스트의 답이 지워진다).
 */
export function formForServer(spec: ChecklistSpec, saved: ChecklistSaved | null, shared: ChecklistShared | null, now: Date = new Date()): ChecklistForm {
  const base = formFromAnswers(spec, saved?.answers ?? null, now);
  return saved && shared ? alignLeads(spec, base, Object.keys(shared.values)) : applySharedValues(spec, base, saved ? null : shared);
}

/** 답이 하나도 안 적혔는가(PDF·인쇄 때 빈 질문지로 보낼지 판단). 머리 칸이 없는 답은 그 칸을 빈 것으로 본다. */
export function isBlankAnswers(answers: ChecklistAnswers): boolean {
  if (
    (answers.checkedAt ?? null) !== null ||
    (answers.staff ?? null) !== null ||
    (answers.contactName ?? null) !== null ||
    (answers.position ?? null) !== null ||
    (answers.phone ?? null) !== null
  ) {
    return false;
  }
  if (Object.values(answers.rows ?? {}).some((lines) => lines.length > 0)) return false;
  return Object.values(answers.values).every((v) => v === null || v === undefined);
}

/** 다운로드 PDF 파일 이름: <제목>_<회사이름>_<YYYYMMDD>.pdf — 제목은 종류마다 다르다(기본 기업인증). */
export function buildChecklistPdfFilename(
  companyName: string | null | undefined,
  now: Date = new Date(),
  title = "기업인증 질문 리스트",
): string {
  const ymd = todayKst(now).replace(/-/g, "");
  const cleanCompany = (companyName ?? "")
    .normalize("NFKC")
    .replace(/[/\\:*?"<>|\p{Cc}]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
  return cleanCompany ? `${title}_${cleanCompany}_${ymd}.pdf` : `${title}_${ymd}.pdf`;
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
