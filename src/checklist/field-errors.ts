// 체크리스트(노션 NO.818·NO.1003) — 서버·화면 검사 오류를 질문·칸에 붙이는 순수 모듈(React 없음).
// form-state 의 줄 수 제한(500줄) 때문에 떼어 냈다. 이름은 form-state 가 그대로 다시 내보낸다.
import { isRowErrorField, rowsQuestions } from "./rows";
import type { ChecklistFieldError, ChecklistQuestion, ChecklistSpec } from "./types";

const HEADER_FIELDS = new Set<string>(["checkedAt", "staff", "contactName", "position", "phone"]);

/** 서버·화면 검사 오류 → 질문/칸별 글(byField)과 전체 글(general). */
export function fieldErrorMap(
  fieldErrors: ChecklistFieldError[] | undefined,
  spec?: ChecklistSpec,
): { byField: Record<string, string>; general: string } {
  const byField: Record<string, string> = {};
  const general: string[] = [];
  const visibleHeaders = spec ? new Set<string>(spec.header.map((h) => h.id)) : HEADER_FIELDS;
  const rowQuestions = spec ? rowsQuestions(spec) : [];
  const knownFields = spec
    ? new Set<string>([...spec.cells.map((c) => c.id), ...spec.groups.flatMap((g) => g.questions).map((q) => q.id), ...rowQuestions.map((q) => q.list)])
    : null;

  for (const e of fieldErrors ?? []) {
    const perField = HEADER_FIELDS.has(e.field)
      ? visibleHeaders.has(e.field)
      : e.field === "values" || e.field === "version" || e.field === "rows"
        ? false
        : knownFields
          ? knownFields.has(e.field) || isRowErrorField(rowQuestions, e.field)
          : true;
    if (perField) {
      if (!(e.field in byField)) byField[e.field] = e.message;
    } else if (!general.includes(e.message)) {
      general.push(e.message);
    }
  }
  return { byField, general: general.join(" ") };
}

/** 질문 한 줄의 오류 찾기 — 질문 id(여러 줄 질문은 list 이름) 또는 그 질문이 쓰는 칸 id 중 첫 오류. */
export function questionError(q: ChecklistQuestion, byField: Record<string, string>): string | undefined {
  if (byField[q.id]) return byField[q.id];
  if (q.type === "rows") return q.list ? byField[q.list] : undefined;
  for (const cid of q.cells) {
    if (byField[cid]) return byField[cid];
  }
  return undefined;
}

