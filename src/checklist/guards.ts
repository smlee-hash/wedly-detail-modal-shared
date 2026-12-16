// 기업인증 체크리스트(노션 NO.818) — 질문지 정본(v2)·저장 기록 모양 확인 가드.
// 모르는 질문 type 이나 정본 사전에 없는 칸 id 를 쓰는 spec 은 거절한다(화면에서 「화면을 새로 고쳐 주세요」로 안내).
import type {
  ChecklistAnswers,
  ChecklistCell,
  ChecklistGroup,
  ChecklistOption,
  ChecklistQuestion,
  ChecklistRange,
  ChecklistSaved,
  ChecklistSpec,
  ChecklistValue,
} from "./types";

const CELL_KINDS: readonly string[] = ["tri", "factory", "int", "months", "check"];
const QUESTION_TYPES: readonly string[] = ["one", "many", "int", "months"];
const CHOICES: readonly string[] = ["yes", "no", "unknown"];
const HEADER_IDS: readonly string[] = ["checkedAt", "staff", "contactName", "position", "phone"];

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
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

function isOptionValue(v: unknown): boolean {
  return (typeof v === "string" && CHOICES.includes(v)) || (typeof v === "number" && Number.isInteger(v));
}

function isOption(v: unknown, cellIds: ReadonlySet<string>): v is ChecklistOption {
  if (!isRecord(v) || typeof v.label !== "string" || v.label.length === 0 || !isRecord(v.set)) return false;
  if (v.alone !== undefined && typeof v.alone !== "boolean") return false;
  const entries = Object.entries(v.set);
  if (entries.length === 0) return false;
  return entries.every(([k, val]) => cellIds.has(k) && isOptionValue(val));
}

function isCell(v: unknown): v is ChecklistCell {
  return (
    isRecord(v) &&
    typeof v.id === "string" &&
    v.id.length > 0 &&
    typeof v.name === "string" &&
    typeof v.kind === "string" &&
    CELL_KINDS.includes(v.kind)
  );
}

function isQuestion(v: unknown, cellIds: ReadonlySet<string>): v is ChecklistQuestion {
  if (!isRecord(v)) return false;
  if (typeof v.id !== "string" || v.id.length === 0) return false;
  if (typeof v.no !== "number" || !Number.isInteger(v.no) || v.no < 1) return false;
  if (typeof v.say !== "string" || v.say.length === 0) return false;
  if (!Array.isArray(v.bold) || !v.bold.every((b) => typeof b === "string")) return false;
  if (typeof v.type !== "string" || !QUESTION_TYPES.includes(v.type)) return false;
  if (!Array.isArray(v.cells) || v.cells.length === 0 || !v.cells.every((id) => typeof id === "string" && cellIds.has(id))) {
    return false;
  }
  if (v.type === "one" || v.type === "many") {
    if (!Array.isArray(v.options) || v.options.length === 0 || !v.options.every((o) => isOption(o, cellIds))) return false;
  } else if (v.type === "int") {
    if (v.min !== undefined && (typeof v.min !== "number" || !Number.isInteger(v.min))) return false;
    if (v.max !== undefined && (typeof v.max !== "number" || !Number.isInteger(v.max))) return false;
  } else if (v.type === "months") {
    if (!isRange(v.years) || !isRange(v.months)) return false;
    if (v.options !== undefined && (!Array.isArray(v.options) || !v.options.every((o) => isOption(o, cellIds)))) return false;
  }
  return true;
}

function isGroup(v: unknown, cellIds: ReadonlySet<string>): v is ChecklistGroup {
  return (
    isRecord(v) &&
    typeof v.id === "string" &&
    v.id.length > 0 &&
    typeof v.title === "string" &&
    typeof v.target === "string" &&
    (v.everyone === undefined || typeof v.everyone === "boolean") &&
    Array.isArray(v.questions) &&
    v.questions.length > 0 &&
    v.questions.every((q) => isQuestion(q, cellIds))
  );
}

/** 질문지 정본 확인: version·title·header·groups·questions·options·cells 가 모두 규약과 맞아야 한다. */
export function isChecklistSpec(v: unknown): v is ChecklistSpec {
  if (!isRecord(v)) return false;
  if (typeof v.version !== "string" || v.version.length === 0) return false;
  if (typeof v.title !== "string") return false;
  if (
    !Array.isArray(v.header) ||
    !v.header.every((h) => isRecord(h) && typeof h.id === "string" && HEADER_IDS.includes(h.id) && typeof h.label === "string")
  ) {
    return false;
  }
  if (!Array.isArray(v.cells) || v.cells.length === 0 || !v.cells.every(isCell)) return false;
  const cellIds = new Set(v.cells.map((c) => c.id));
  if (!Array.isArray(v.groups) || v.groups.length === 0 || !v.groups.every((g) => isGroup(g, cellIds))) return false;
  return true;
}

function isValue(v: unknown): v is ChecklistValue {
  return v === null || (typeof v === "string" && CHOICES.includes(v)) || (typeof v === "number" && Number.isFinite(v));
}

/** 답 묶음 — values 가 객체여야 한다. 모양이 틀린 칸 값은 뺀다. */
export function parseChecklistAnswers(v: unknown): ChecklistAnswers | null {
  if (!isRecord(v) || !isRecord(v.values) || typeof v.version !== "string") return null;
  const values: Record<string, ChecklistValue> = {};
  for (const [id, value] of Object.entries(v.values)) {
    if (isValue(value)) values[id] = value;
  }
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

/** 저장된 기록 — 답·저장 시각·리포트 상태가 모양대로 있어야 한다. */
export function isChecklistSaved(v: unknown): v is ChecklistSaved {
  return (
    isRecord(v) &&
    parseChecklistAnswers(v.answers) !== null &&
    typeof v.savedAt === "string" &&
    isRecord(v.report) &&
    typeof v.report.status === "string"
  );
}
