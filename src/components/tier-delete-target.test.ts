import { describe, expect, it } from "vitest";
import { pendingTierDelete, pendingTierIndex } from "./tier-delete-target";

// 차수 삭제 확인창 — 확인창을 연 뒤 목록이 바뀌어도(다시 읽기·다른 차수 삭제) 사용자가 고른 차수만 지운다.
// 관문 자동 리뷰 [P1] 「자리(idx)로만 지워 확인창이 떠 있는 동안 목록이 밀리면 다른 차수를 지움」 재현 시험.
describe("pendingTierIndex — 확인창에서 고른 차수를 지금 목록에서 다시 찾기", () => {
  const A = { id: "a", 금액: 1 };
  const B = { id: "b", 금액: 2 };
  const C = { id: "c", 금액: 3 };

  it("목록이 그대로면 고른 자리를 돌려준다", () => {
    const list = [A, B, C];
    expect(pendingTierIndex(list, pendingTierDelete(list, 1))).toBe(1);
  });

  it("확인창이 떠 있는 동안 앞 차수가 빠져 자리가 밀려도 고른 차수(B)를 찾는다 — C 를 지우지 않는다", () => {
    const pending = pendingTierDelete([A, B, C], 1);
    expect(pendingTierIndex([B, C], pending)).toBe(0);
  });

  it("고른 차수가 이미 없어졌으면 아무것도 지우지 않는다(-1)", () => {
    const pending = pendingTierDelete([A, B, C], 1);
    expect(pendingTierIndex([A, C], pending)).toBe(-1);
  });

  it("id 없는 옛 차수는 목록 길이가 그대로일 때만 그 자리를 지운다", () => {
    const old = [{ 금액: 1 }, { 금액: 2 }];
    const pending = pendingTierDelete(old, 1);
    expect(pendingTierIndex(old, pending)).toBe(1);
    expect(pendingTierIndex([{ 금액: 2 }], pending)).toBe(-1);
    expect(pendingTierIndex([{ 금액: 1 }, { 금액: 2 }, { 금액: 3 }], pending)).toBe(-1);
  });

  it("id 없는 차수 자리에 id 있는 차수가 들어왔으면 지우지 않는다", () => {
    const pending = pendingTierDelete([{ 금액: 1 }, { 금액: 2 }], 1);
    expect(pendingTierIndex([{ 금액: 1 }, { id: "x", 금액: 2 }], pending)).toBe(-1);
  });

  it("같은 id 차수가 둘이면 고른 자리(2차)를 지운다 — 첫 자리(1차)를 지우지 않는다(4회차 리뷰)", () => {
    const list = [{ id: "t1", 금액: 1 }, { id: "t1", 금액: 2 }];
    expect(pendingTierIndex(list, pendingTierDelete(list, 1))).toBe(1);
    expect(pendingTierIndex(list, pendingTierDelete(list, 0))).toBe(0);
  });

  it("같은 id 차수가 둘인데 목록 길이가 바뀌었으면 어느 것인지 몰라 지우지 않는다", () => {
    const pending = pendingTierDelete([{ id: "x" }, { id: "t1", 금액: 1 }, { id: "t1", 금액: 2 }], 1);
    expect(pendingTierIndex([{ id: "t1", 금액: 1 }, { id: "t1", 금액: 2 }], pending)).toBe(-1);
  });

  it("합친 목록의 자리 표시 id(gm0~noid0)는 id 없는 차수처럼 목록 길이가 그대로일 때만 지운다(4회차 리뷰 P2)", () => {
    const merged = [{ id: "gm0~noid0", 금액: 1 }, { id: "gm0~noid1", 금액: 2 }];
    const pending = pendingTierDelete(merged, 0);
    expect(pendingTierIndex(merged, pending)).toBe(0);
    // 서버에서 첫 차수가 빠져 다시 읽으면 남은 차수가 gm0~noid0 을 받는다 — 그것을 지우지 않는다.
    expect(pendingTierIndex([{ id: "gm0~noid0", 금액: 2 }], pending)).toBe(-1);
  });

  it("없는 자리·빈 확인창은 -1", () => {
    expect(pendingTierIndex([A], null)).toBe(-1);
    expect(pendingTierIndex([A], pendingTierDelete([A], 5))).toBe(-1);
    expect(pendingTierIndex([A], pendingTierDelete([A], -1))).toBe(-1);
  });
});
