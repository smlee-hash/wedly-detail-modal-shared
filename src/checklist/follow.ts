// 이어지는 질문(when) — 앞 질문의 답과 이어지는 질문 사이의 맞춤(순수 모듈, React 없음).
// 정책자금의 「밀린 세금이 있나요? 예/아니오」와 「어떤 것이 밀려 있나요?」 같은 짝이 이 파일의 대상이다.
// 질문 글·선택지 글·칸 이름은 모두 spec(when·set·options)에서 읽는다 — 이 파일에는 적지 않는다.
// form-state 가 이 파일의 함수를 값으로 가져오므로, 이 파일은 form-state 를 타입으로만 가져온다(순환 방지).
import type { ChecklistForm } from "./form-state";
import { isQuestionShown, openWhenRows } from "./rows";
import type { ChecklistOption, ChecklistQuestion, ChecklistSpec, ChecklistValue } from "./types";

type Values = Record<string, ChecklistValue>;
/** when 이 있는 여러 개 고르기 질문. */
type FollowMany = ChecklistQuestion & { when: NonNullable<ChecklistQuestion["when"]> };

function hasOwn(o: object, k: string): boolean {
  return Object.prototype.hasOwnProperty.call(o, k);
}

/** 선택지가 켜져 있는가 — set 의 모든 칸이 값과 같아야 켜진다. */
export function optionOn(opt: ChecklistOption, values: Values): boolean {
  const entries = Object.entries(opt.set);
  return entries.length > 0 && entries.every(([k, v]) => values[k] === v);
}

function followManys(spec: ChecklistSpec): FollowMany[] {
  return spec.groups.flatMap((g) => g.questions).filter((q): q is FollowMany => q.type === "many" && q.when !== undefined);
}

/** 이어지는 질문이 매달린 앞 질문 — when.cell 을 자기 칸으로 쓰는, 이어지는 질문이 아닌 첫 질문. */
function parentOf(spec: ChecklistSpec, w: FollowMany): ChecklistQuestion | undefined {
  return spec.groups.flatMap((g) => g.questions).find((q) => !q.when && q.cells.includes(w.when.cell));
}

/**
 * 「예」로 켜 둔 칸 — 이 질문의 보통(alone 아닌) 선택지가 적는 값과 같은 값이 든 칸.
 * 「아니오」「모름」처럼 보통 선택지가 적지 않는 값은 켠 칸으로 치지 않는다(다른 체크리스트가 적어 둔 답일 수 있어서).
 */
export function positiveCells(q: ChecklistQuestion, values: Values): string[] {
  const normal = (q.options ?? []).filter((o) => !o.alone);
  return q.cells.filter((id) => {
    const v = values[id];
    return v !== null && v !== undefined && normal.some((o) => hasOwn(o.set, id) && o.set[id] === v);
  });
}

/**
 * 이어지는 질문의 칸으로 보아야 할 앞 질문 답.
 * - 이어지는 질문의 칸이 하나라도 켜져 있으면 when.value(「예」).
 * - 아니면 앞 질문의 선택지 중, when.cell 말고 쓰는 칸들이 지금 값과 모두 같은 것(「아니오」) 의 값.
 * - 그것도 아니면 비운다(null).
 */
function leadFor(spec: ChecklistSpec, w: FollowMany, values: Values): string | null {
  if ((w.options ?? []).some((o) => optionOn(o, values))) return w.when.value;
  for (const o of parentOf(spec, w)?.options ?? []) {
    const lead = o.set[w.when.cell];
    if (typeof lead !== "string" || lead === w.when.value) continue;
    const extras = Object.entries(o.set).filter(([k]) => k !== w.when.cell);
    if (extras.length > 0 && extras.every(([k, v]) => values[k] === v)) return lead;
  }
  return null;
}

/**
 * 함께 쓰는 칸이 실제로 바뀐 뒤 — 바뀐 칸이 있는 이어지는 질문의 앞 질문 답을 칸 값에 맞춘다.
 * 바뀌지 않은 칸의 이어지는 질문은 건드리지 않아, 사용자가 누르고 아직 저장하지 않은 답이 남는다.
 * 답이 지워지기만 했으면(모두 빈칸) 「예」는 둔다 — 무엇이 밀렸는지만 다시 고르면 된다.
 * 맞출 것이 없으면 같은 폼을 돌려준다.
 */
export function alignLeads(spec: ChecklistSpec, form: ChecklistForm, changedIds: readonly string[]): ChecklistForm {
  let values = form.values;
  for (const w of followManys(spec)) {
    const changed = w.cells.filter((id) => changedIds.includes(id));
    if (changed.length === 0) continue;
    const lead = leadFor(spec, w, values);
    const onlyCleared = changed.every((id) => (values[id] ?? null) === null);
    if (lead === null && onlyCleared && values[w.when.cell] === w.when.value) continue;
    if (values[w.when.cell] !== lead) values = { ...values, [w.when.cell]: lead };
  }
  return values === form.values ? form : { ...form, values };
}

/**
 * 질문(answered)에 답한 직후 — 화면이 단추를 누른 뒤 꼭 거치는 길.
 * 1) 그 답으로 숨은 이어지는 여러 개 고르기의 「예」로 켠 칸을 비운다(「아니오」·「모름」은 둔다).
 * 2) 그 답으로 펼쳐진 이어지는 여러 줄 질문에 줄이 없으면 빈 줄 하나를 더한다.
 */
export function afterAnswer(spec: ChecklistSpec, form: ChecklistForm, answered: ChecklistQuestion): ChecklistForm {
  let values = form.values;
  for (const w of followManys(spec)) {
    if (!answered.cells.includes(w.when.cell) || isQuestionShown(w, form)) continue;
    const on = positiveCells(w, values);
    if (on.length > 0) values = { ...values, ...Object.fromEntries(on.map((id) => [id, null])) };
  }
  return openWhenRows(spec, values === form.values ? form : { ...form, values }, answered);
}
