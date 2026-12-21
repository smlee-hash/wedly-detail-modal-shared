// 차수 삭제 확인창이 「무엇을 지울지」 기억하는 값.
// 확인창이 떠 있는 동안 목록이 바뀔 수 있다(저장 뒤 다시 읽기·다른 차수 삭제). 자리(idx)만 기억하면
// 앞 차수가 빠졌을 때 사용자가 고르지 않은 다음 차수를 지운다(관문 자동 리뷰 [P1]).
// 그래서 고를 때의 차수 id 를 함께 기억하고, 목록이 바뀌었으면 지금 목록에서 그 id 로 다시 찾는다.
// id 가 없는 옛 차수는 목록 길이가 그대로이고 그 자리도 여전히 id 가 없을 때만 그 자리를 지운다.
// 합친 목록이 id 없는 옛 차수에 붙이는 자리 표시 id(`gm0~noid0`)도 줄 안 위치로 정해져 앞 차수가 빠지면
// 다른 차수에 옮겨 붙으므로 id 없는 차수와 똑같이 다룬다(4회차 리뷰 P2).

import { parseMergedTierId } from "./gov-merged-tiers";

export type PendingTierDelete = { idx: number; id?: string; count: number };

type TierLike = Readonly<Record<string, unknown>>;

const tierId = (tier: TierLike | undefined): string | undefined => {
  const id = tier?.id;
  if (typeof id !== "string" || id === "") return undefined;
  return parseMergedTierId(id)?.originalId === "" ? undefined : id;
};

/** 확인창을 열 때 — 고른 자리와 그 차수 id, 그때 목록 길이를 기억한다. */
export function pendingTierDelete(list: ReadonlyArray<TierLike>, idx: number): PendingTierDelete {
  return { idx, id: tierId(list[idx]), count: list.length };
}

/** 지금 목록에서 확인창이 고른 차수의 자리. 못 찾으면 -1(아무것도 지우지 않는다). */
export function pendingTierIndex(list: ReadonlyArray<TierLike>, pending: PendingTierDelete | null): number {
  if (!pending) return -1;
  const sameShape = pending.idx >= 0 && pending.idx < list.length && list.length === pending.count;
  if (pending.id === undefined) return sameShape && tierId(list[pending.idx]) === undefined ? pending.idx : -1;
  // 목록이 그대로이고 그 자리 id 도 같으면 그 자리 — 같은 id 차수가 여럿이어도 고른 차수를 지운다(4회차 리뷰).
  if (sameShape && tierId(list[pending.idx]) === pending.id) return pending.idx;
  // 목록이 바뀌었으면 id 로 다시 찾되, 같은 id 가 여럿이면 어느 것인지 몰라 지우지 않는다.
  const at = list.findIndex((t) => tierId(t) === pending.id);
  if (at < 0) return -1;
  return list.findIndex((t, i) => i > at && tierId(t) === pending.id) < 0 ? at : -1;
}
