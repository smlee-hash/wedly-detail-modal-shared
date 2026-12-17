// 다른 체크리스트를 저장한 뒤 새로 불러온 기록에서, 함께 쓰는 칸(체납) 가운데 정말 바뀐 답만 고른다.
// 순수 함수만 둔다.
import type { ChecklistSaved, ChecklistShared, ChecklistSpec, ChecklistValue } from "./types";

/** 서버가 한 번에 알려 준 것 — 저장 기록과 함께 쓰는 답. */
export type ServerView = { saved: ChecklistSaved | null; shared: ChecklistShared | null };

/** 서버가 아는 그 칸의 답. 저장 기록이 있으면 서버가 함께 쓰는 칸을 이미 덮어 준 기록을 본다. */
function valueOf(view: ServerView, id: string): ChecklistValue {
  return (view.saved ? view.saved.answers.values[id] : view.shared?.values[id]) ?? null;
}

/**
 * 같은 저장 기록을 두 번 읽은 사이에 값이 달라진 칸만 담는다(빈칸으로 바뀐 칸은 null). 달라진 칸이 없으면 null.
 * 답은 그대로인데 저장 시각만 새로워진 것을 바뀐 답으로 보면, 화면에 적어 두고 저장하지 않은 답을 옛 답으로 덮는다.
 */
export function changedShared(spec: ChecklistSpec, before: ServerView, after: ServerView): ChecklistShared | null {
  const changed = spec.cells.filter((c) => valueOf(before, c.id) !== valueOf(after, c.id));
  if (changed.length === 0) return null;
  return {
    values: Object.fromEntries(changed.map((c) => [c.id, valueOf(after, c.id)])),
    at: after.shared?.at ?? before.shared?.at ?? "",
  };
}
