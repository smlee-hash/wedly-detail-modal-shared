// 체크리스트(노션 NO.818·NO.1003) — 질문지 정본·저장 기록 모양 확인 가드.
// 종류(kind)마다 규칙이 다르다: 없거나 "cert" 면 기업인증, "policy-fund" 면 정책자금, 그 밖은 거절한다.
// 모르는 질문 type 이나 정본 사전에 없는 칸 id 를 쓰는 spec 은 거절한다(화면에서 「화면을 새로 고쳐 주세요」로 안내).
import type {
  ChecklistAnswers,
  ChecklistCell,
  ChecklistGroup,
  ChecklistOption,
  ChecklistQuestion,
  ChecklistRange,
  ChecklistRow,
  ChecklistRowField,
  ChecklistRowFieldOption,
  ChecklistRowValue,
  ChecklistSaved,
  ChecklistShared,
  ChecklistSpec,
  ChecklistValue,
} from "./types";

type KindRules = {
  policy: boolean;
  cellKinds: readonly string[];
  questionTypes: readonly string[];
  /** 선택지 set 의 값으로 허용하는 모양. */
  optionValue: (v: unknown) => boolean;
};

const CHOICES: readonly string[] = ["yes", "no", "unknown"];
const HEADER_IDS: readonly string[] = ["checkedAt", "staff", "contactName", "position", "phone"];
/** 정책자금 선택지 값·답 글자 값의 최대 길이. */
const TEXT_MAX = 40;

function isText(v: unknown): v is string {
  return typeof v === "string" && v.length > 0;
}

function isShortText(v: unknown): v is string {
  return isText(v) && v.length <= TEXT_MAX;
}

function isOptionalInt(v: unknown): boolean {
  return v === undefined || (typeof v === "number" && Number.isInteger(v));
}

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

const CERT_RULES: KindRules = {
  policy: false,
  cellKinds: ["tri", "factory", "int", "months", "check"],
  questionTypes: ["one", "many", "int", "months"],
  optionValue: (v) => (typeof v === "string" && CHOICES.includes(v)) || (typeof v === "number" && Number.isInteger(v)),
};

const POLICY_RULES: KindRules = {
  policy: true,
  cellKinds: ["choice", "int", "text"],
  questionTypes: ["one", "many", "int", "rows", "text"],
  optionValue: (v) => isShortText(v) || (typeof v === "number" && Number.isInteger(v)),
};

function rulesOf(kind: unknown): KindRules | null {
  if (kind === undefined || kind === "cert") return CERT_RULES;
  return kind === "policy-fund" ? POLICY_RULES : null;
}

function isRange(v: unknown): v is ChecklistRange {
  return (
    isRecord(v) &&
    typeof v.min === "number" &&
    Number.isInteger(v.min) &&
    typeof v.max === "number" &&
    Number.isInteger(v.max) &&
    v.min <= v.max &&
    typeof v.unit === "string"
  );
}

function isOption(v: unknown, cellIds: ReadonlySet<string>, rules: KindRules): v is ChecklistOption {
  if (!isRecord(v) || typeof v.label !== "string" || v.label.length === 0 || !isRecord(v.set)) return false;
  if (v.alone !== undefined && typeof v.alone !== "boolean") return false;
  const entries = Object.entries(v.set);
  if (entries.length === 0) return false;
  return entries.every(([k, val]) => cellIds.has(k) && rules.optionValue(val));
}

function isCell(v: unknown, rules: KindRules): v is ChecklistCell {
  return isRecord(v) && isText(v.id) && typeof v.name === "string" && typeof v.kind === "string" && rules.cellKinds.includes(v.kind);
}

function isRowFieldOption(v: unknown): v is ChecklistRowFieldOption {
  return (
    isRecord(v) &&
    isText(v.label) &&
    isShortText(v.value) &&
    (v.alone === undefined || typeof v.alone === "boolean")
  );
}

function isRowField(v: unknown): v is ChecklistRowField {
  if (!isRecord(v) || !isText(v.id) || !isText(v.say)) return false;
  if (v.after !== undefined && typeof v.after !== "string") return false;
  // 흐린 예 글은 글 칸에만 있다.
  if (v.hint !== undefined && !(v.type === "text" && typeof v.hint === "string")) return false;
  if (v.maxLength !== undefined && !(v.type === "text" && typeof v.maxLength === "number" && Number.isInteger(v.maxLength) && v.maxLength >= 1 && v.maxLength <= TEXT_MAX)) {
    return false;
  }
  if (v.type === "month" || v.type === "text") return true;
  if (v.type === "int") {
    if (!isOptionalInt(v.min) || !isOptionalInt(v.max) || v.unknown !== undefined) return false;
    return v.options === undefined || (Array.isArray(v.options) && v.options.length > 0 && v.options.every(isRowFieldOption));
  }
  if (v.type !== "one" && v.type !== "many") return false;
  return Array.isArray(v.options) && v.options.length > 0 && v.options.every(isRowFieldOption);
}

/** 여러 줄 질문(rows)만의 칸 — 줄 이름·단추 글·최대 줄 수·줄 안의 칸. */
function hasValidRowsParts(v: Record<string, unknown>): boolean {
  if (!isText(v.list) || !isText(v.rowLabel) || !isText(v.addLabel)) return false;
  if (typeof v.maxRows !== "number" || !Number.isInteger(v.maxRows) || v.maxRows < 1) return false;
  if (v.blankRows !== undefined && !(typeof v.blankRows === "number" && Number.isInteger(v.blankRows) && v.blankRows >= 0 && v.blankRows <= v.maxRows)) return false;
  if (!Array.isArray(v.fields) || v.fields.length === 0 || !v.fields.every(isRowField)) return false;
  return new Set(v.fields.map((f) => f.id)).size === v.fields.length;
}

/** 이어지는 질문의 조건 — 정책자금만, 칸 사전에 있는 칸과 짧은 글자 값. */
function isWhen(v: unknown, cellIds: ReadonlySet<string>, rules: KindRules): boolean {
  return rules.policy && isRecord(v) && isText(v.cell) && cellIds.has(v.cell) && isShortText(v.value);
}

function isQuestion(v: unknown, cellIds: ReadonlySet<string>, rules: KindRules): v is ChecklistQuestion {
  if (!isRecord(v)) return false;
  if (!isText(v.id)) return false;
  if (typeof v.no !== "number" || !Number.isInteger(v.no) || v.no < 1) return false;
  if (!isText(v.say)) return false;
  if (!Array.isArray(v.bold) || !v.bold.every((b) => typeof b === "string")) return false;
  if (v.sayMuted !== undefined && !(rules.policy && typeof v.sayMuted === "string")) return false;
  if (v.when !== undefined && !isWhen(v.when, cellIds, rules)) return false;
  // 다른 답을 지우지 않는 켜기는 정책자금의 여러 개 고르기에만 있다.
  if (v.keepOthers !== undefined && !(rules.policy && v.type === "many" && typeof v.keepOthers === "boolean")) return false;
  // 선택지 없이도 받는 값도 정책자금의 여러 개 고르기에만 있다 — 짧은 글자 목록.
  if (v.alsoAccept !== undefined && !(rules.policy && v.type === "many" && Array.isArray(v.alsoAccept) && v.alsoAccept.every(isShortText))) return false;
  if (typeof v.type !== "string" || !rules.questionTypes.includes(v.type)) return false;
  if (v.hint !== undefined && !(v.type === "text" && typeof v.hint === "string")) return false;
  if (!Array.isArray(v.cells) || !v.cells.every((id) => typeof id === "string" && cellIds.has(id))) return false;
  // rows 질문은 칸 사전을 안 쓰므로 cells 가 비어도 된다.
  if (v.type !== "rows" && v.cells.length === 0) return false;
  if (v.type === "one" || v.type === "many") {
    if (!Array.isArray(v.options) || v.options.length === 0 || !v.options.every((o) => isOption(o, cellIds, rules))) return false;
    // 한 선택지가 여러 칸을 적는 한 개 고르기(「아니오」가 세 칸을 함께 적는 경우)는 정책자금만 쓴다.
    if (v.type === "one" && !rules.policy && v.options.some((o: ChecklistOption) => Object.keys(o.set).length > 1)) return false;
  } else if (v.type === "int") {
    if (!isOptionalInt(v.min) || !isOptionalInt(v.max)) return false;
    // 「모름」 체크 칸과 구간 선택지(v2.2 신용점수 4구간)는 정책자금 숫자 질문에만 있다.
    if (v.unknown !== undefined && !(rules.policy && isShortText(v.unknown))) return false;
    if (v.options !== undefined && !(rules.policy && Array.isArray(v.options) && v.options.length > 0 && v.options.every((o) => isOption(o, cellIds, rules)))) {
      return false;
    }
  } else if (v.type === "text") {
    if (v.cells.length !== 1) return false;
  } else if (v.type === "months") {
    if (!isRange(v.years) || !isRange(v.months)) return false;
    if (v.options !== undefined && (!Array.isArray(v.options) || !v.options.every((o) => isOption(o, cellIds, rules)))) return false;
  } else if (v.type === "rows") {
    return hasValidRowsParts(v);
  }
  return true;
}

/** 이어지는 질문(when)은 같은 묶음 앞쪽의 이어지는 질문이 아닌 질문이 쓰는 칸을 가리켜야 한다 — 화면이 그 질문 아래에 그리기 때문이다. */
function hasParentForEachWhen(questions: readonly ChecklistQuestion[]): boolean {
  const parentCells = new Set<string>();
  for (const q of questions) {
    if (q.when) {
      if (!parentCells.has(q.when.cell)) return false;
    } else {
      q.cells.forEach((id) => parentCells.add(id));
    }
  }
  return true;
}

function isGroup(v: unknown, cellIds: ReadonlySet<string>, rules: KindRules): v is ChecklistGroup {
  return (
    isRecord(v) &&
    isText(v.id) &&
    // 묶음 제목은 빈 글이어도 받는다(정책자금은 제목 줄 없이 한 상자로 그린다).
    typeof v.title === "string" &&
    // 배지 글(target)은 기업인증만 꼭 있어야 한다.
    (rules.policy ? v.target === undefined || typeof v.target === "string" : typeof v.target === "string") &&
    (v.everyone === undefined || typeof v.everyone === "boolean") &&
    Array.isArray(v.questions) &&
    v.questions.length > 0 &&
    v.questions.every((q) => isQuestion(q, cellIds, rules)) &&
    hasParentForEachWhen(v.questions as ChecklistQuestion[])
  );
}

/** 질문지 정본 확인: kind·version·title·header·groups·questions·options·cells 가 그 종류의 규약과 맞아야 한다. */
export function isChecklistSpec(v: unknown): v is ChecklistSpec {
  if (!isRecord(v)) return false;
  const rules = rulesOf(v.kind);
  if (!rules) return false;
  if (typeof v.version !== "string" || v.version.length === 0) return false;
  if (typeof v.title !== "string") return false;
  if (
    !Array.isArray(v.header) ||
    !v.header.every((h) => isRecord(h) && typeof h.id === "string" && HEADER_IDS.includes(h.id) && typeof h.label === "string")
  ) {
    return false;
  }
  if (!Array.isArray(v.cells) || v.cells.length === 0 || !v.cells.every((c) => isCell(c, rules))) return false;
  const cellIds = new Set<string>(v.cells.map((c) => c.id));
  if (!Array.isArray(v.groups) || v.groups.length === 0 || !v.groups.every((g) => isGroup(g, cellIds, rules))) return false;
  return true;
}

/** 기업인증 답 값 — null, yes·no·unknown, 숫자. */
function isCertValue(v: unknown): v is ChecklistValue {
  return v === null || (typeof v === "string" && CHOICES.includes(v)) || (typeof v === "number" && Number.isFinite(v));
}

/** 정책자금 답 값 — null, 유한한 숫자, 40자(코드 포인트) 이하 글자. */
function isPolicyValue(v: unknown): v is ChecklistValue {
  return v === null || (typeof v === "number" && Number.isFinite(v)) || (typeof v === "string" && Array.from(v).length <= TEXT_MAX);
}

/** 정책자금 여러 줄 한 칸의 값 — 일반 정책자금 값 또는 짧은 글자 배열(v2.2 대출 성격 등 many 칸). */
function isPolicyRowValue(v: unknown): v is ChecklistRowValue {
  return isPolicyValue(v) || (Array.isArray(v) && v.every((item) => isShortText(item)));
}

function cleanValues(src: Record<string, unknown>, isValue: (v: unknown) => v is ChecklistValue): Record<string, ChecklistValue> {
  const out: Record<string, ChecklistValue> = {};
  for (const [id, value] of Object.entries(src)) {
    if (isValue(value)) out[id] = value;
  }
  return out;
}

function cleanRowValues(src: Record<string, unknown>): ChecklistRow {
  const out: ChecklistRow = {};
  for (const [id, value] of Object.entries(src)) {
    if (isPolicyRowValue(value)) out[id] = value;
  }
  return out;
}

/** 여러 줄 답 — 목록인 열쇠만, 줄은 객체인 것만, 줄 안의 값은 칸 값 규칙으로 거른다. */
function cleanRows(src: Record<string, unknown>): Record<string, ChecklistRow[]> {
  const out: Record<string, ChecklistRow[]> = {};
  for (const [list, lines] of Object.entries(src)) {
    if (Array.isArray(lines)) out[list] = lines.filter(isRecord).map((line) => cleanRowValues(line));
  }
  return out;
}

/** 정책자금 머리 칸 넷 — 글자로 적힌 칸만 남긴다. */
function policyHead(v: Record<string, unknown>): Partial<Pick<ChecklistAnswers, "staff" | "contactName" | "position" | "phone">> {
  const out: Partial<Pick<ChecklistAnswers, "staff" | "contactName" | "position" | "phone">> = {};
  for (const id of ["staff", "contactName", "position", "phone"] as const) {
    const t = v[id];
    if (typeof t === "string" && Array.from(t).length <= TEXT_MAX) out[id] = t;
  }
  return out;
}

/** 답 묶음 — values 가 객체여야 한다. 모양이 틀린 칸 값은 뺀다. rows 가 객체로 있으면 정책자금 답이다. */
export function parseChecklistAnswers(v: unknown): ChecklistAnswers | null {
  if (!isRecord(v) || !isRecord(v.values) || typeof v.version !== "string") return null;
  if (isRecord(v.rows)) {
    return { version: v.version, ...policyHead(v), values: cleanValues(v.values, isPolicyValue), rows: cleanRows(v.rows) };
  }
  const values = cleanValues(v.values, isCertValue);
  const contactName = typeof v.contactName === "string" ? v.contactName : null;
  const position = typeof v.position === "string" ? v.position : null;
  const phone = typeof v.phone === "string" ? v.phone : null;
  return {
    version: v.version,
    checkedAt: typeof v.checkedAt === "string" ? v.checkedAt : null,
    staff: typeof v.staff === "string" ? v.staff : null,
    ...(contactName !== null ? { contactName } : {}),
    ...(position !== null ? { position } : {}),
    ...(phone !== null ? { phone } : {}),
    values,
  };
}

/** 저장된 기록 — 답·저장 시각이 모양대로 있어야 한다. 기업인증은 리포트 상태도 있어야 하고, 정책자금은 있으면 모양만 본다. */
export function isChecklistSaved(v: unknown): v is ChecklistSaved {
  if (!isRecord(v) || parseChecklistAnswers(v.answers) === null || typeof v.savedAt !== "string") return false;
  const policy = isRecord(v.answers) && isRecord(v.answers.rows);
  if (policy && v.report === undefined) return true;
  return isRecord(v.report) && typeof v.report.status === "string";
}

/** 함께 쓰는 답 — 시각(at)과 값이 있어야 하고, 남는 값이 하나도 없으면 null. */
export function parseChecklistShared(v: unknown): ChecklistShared | null {
  if (!isRecord(v) || !isText(v.at) || !isRecord(v.values)) return null;
  const values = cleanValues(v.values, isPolicyValue);
  return Object.keys(values).length > 0 ? { values, at: v.at } : null;
}
