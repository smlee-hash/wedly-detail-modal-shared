import type { FieldDef } from "@wedly/ui-shared";

export type HiddenFieldSlot = { field: FieldDef; index: number };

export function splitHiddenFields(
  all: FieldDef[],
  isHidden: (f: FieldDef) => boolean,
): { visible: FieldDef[]; hidden: HiddenFieldSlot[] } {
  const visible: FieldDef[] = [];
  const hidden: HiddenFieldSlot[] = [];
  for (let i = 0; i < all.length; i++) {
    const f = all[i];
    if (isHidden(f)) hidden.push({ field: f, index: i });
    else visible.push(f);
  }
  return { visible, hidden };
}

export type HiddenFieldConflictKind = "overlap" | "hidden-name";

// 새로 만들거나 이름을 바꾼 칸이 숨긴 칸과 실제로 겹치는지("overlap"),
// 아니면 저장하면 이 화면에서 숨겨지는 이름 규칙에 걸리는지("hidden-name") 구분해 돌려준다.
export function hiddenFieldConflictKind(
  candidate: FieldDef,
  hidden: HiddenFieldSlot[],
  isHidden: (f: FieldDef) => boolean,
): HiddenFieldConflictKind | null {
  const name = candidate.label.trim();
  if (hidden.some(({ field }) => field.key === candidate.key || field.label.trim() === name)) return "overlap";
  if (isHidden({ ...candidate, label: name })) return "hidden-name";
  return null;
}

// 새로 만들거나 이름을 바꾼 칸이 숨긴 칸과 이름·키가 겹치거나, 저장하면 다시 숨겨질 이름이면 true.
// 관리자 눈에 안 보이는 같은 이름 칸이 하나 더 생기거나 만든 칸이 사라져 보이지 않게 막는다.
export function conflictsWithHiddenField(
  candidate: FieldDef,
  hidden: HiddenFieldSlot[],
  isHidden: (f: FieldDef) => boolean,
): boolean {
  return hiddenFieldConflictKind(candidate, hidden, isHidden) !== null;
}

export function mergeHiddenFields(
  visible: FieldDef[],
  hidden: HiddenFieldSlot[],
): FieldDef[] {
  if (hidden.length === 0) return visible;
  const result = visible.slice();
  const ordered = hidden.slice().sort((a, b) => a.index - b.index);
  for (const { field, index } of ordered) {
    const at = index > result.length ? result.length : index;
    result.splice(at, 0, field);
  }
  return result;
}
