// 차수 삭제 확인창이 「무엇을 지울지」 기억하는 값.
// 확인창이 떠 있는 동안 목록이 바뀔 수 있다(저장 뒤 다시 읽기·다른 차수 삭제). 자리(idx)만 기억하면
// 앞 차수가 빠졌을 때 사용자가 고르지 않은 다음 차수를 지운다(관문 자동 리뷰 [P1]).
// 그래서 고를 때의 차수 id 를 함께 기억하고, 지울 때 지금 목록에서 그 id 로 다시 찾는다.
// id 가 없는 옛 차수는 목록 길이가 그대로이고 그 자리도 여전히 id 가 없을 때만 그 자리를 지운다.

export type PendingTierDelete = { idx: number; id?: string; count: number };

type TierLike = Readonly<Record<string, unknown>>;

const tierId = (tier: TierLike | undefined): string | undefined =>
  typeof tier?.id === "string" && tier.id !== "" ? tier.id : undefined;

/** 확인창을 열 때 — 고른 자리와 그 차수 id, 그때 목록 길이를 기억한다. */
export function pendingTierDelete(list: ReadonlyArray<TierLike>, idx: number): PendingTierDelete {
  return { idx, id: tierId(list[idx]), count: list.length };
}

/** 지금 목록에서 확인창이 고른 차수의 자리. 못 찾으면 -1(아무것도 지우지 않는다). */
export function pendingTierIndex(list: ReadonlyArray<TierLike>, pending: PendingTierDelete | null): number {
  if (!pending) return -1;
  if (pending.id !== undefined) return list.findIndex((t) => tierId(t) === pending.id);
  if (pending.idx < 0 || pending.idx >= list.length || list.length !== pending.count) return -1;
  return tierId(list[pending.idx]) === undefined ? pending.idx : -1;
}
