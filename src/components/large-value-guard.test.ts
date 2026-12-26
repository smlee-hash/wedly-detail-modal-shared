import { describe, expect, it } from "vitest";
import type { FieldDef, TierData } from "@wedly/ui-shared";
import { largeValueKind, largeValueText, newLargeValues, rebaseTierEdit } from "./large-value-guard";

const fields: FieldDef[] = [
  { key: "환급액", label: "국세환급액", type: "number" },
  { key: "요율", label: "국세환급액 수수료율", type: "percent" },
  { key: "예상", label: "예상 수수료", type: "formula", formulaResult: "number" },
  { key: "몫", label: "배분율", type: "formula", formulaResult: "percent" },
  { key: "메모", label: "메모", type: "text" },
  { key: "계약일", label: "계약일", type: "date" },
];
const tier = (id: string, values: Record<string, unknown>) => ({ id, label: "1차", ...values }) as TierData;

describe("큰 값 판정 — 수수료율 100% 초과·금액 100억 원 이상", () => {
  it("경계: 100%·99.9억은 통과, 100.01%·100억은 걸린다", () => {
    expect(largeValueKind(fields[1], 100)).toBeNull();
    expect(largeValueKind(fields[1], 100.01)).toBe("rate");
    expect(largeValueKind(fields[0], 9_999_999_999)).toBeNull();
    expect(largeValueKind(fields[0], 10_000_000_000)).toBe("amount");
  });
  it("쉼표·% 가 붙은 글자도 숫자로 읽고, 빈 값·글자·날짜 칸은 보지 않는다", () => {
    expect(largeValueKind(fields[0], "10,000,000,000")).toBe("amount");
    expect(largeValueKind(fields[1], "300%")).toBe("rate");
    for (const v of [null, undefined, "", "없음", Number.NaN]) expect(largeValueKind(fields[0], v)).toBeNull();
    expect(largeValueKind(fields[4], 20_000_000_000)).toBeNull();
    expect(largeValueKind(fields[5], "20261226000")).toBeNull();
  });
  it("보여 줄 글자", () => {
    expect(largeValueText("rate", 1300.5)).toBe("1,300.5%");
    expect(largeValueText("amount", 12_000_000_000)).toBe("12,000,000,000원");
  });
});

describe("이번에 바뀐 큰 값만 묻는다", () => {
  it("새로 넣은 값·사람이 고친 수식 값을 찾고, 이미 저장된 큰 값은 다시 묻지 않는다", () => {
    const saved = [tier("a", { 환급액: 20_000_000_000, 요율: 30 })];
    const next = [tier("a", { 환급액: 20_000_000_000, 요율: 300, _ovr_예상: 11_000_000_000, _ovr_몫: 120 })];
    expect(newLargeValues(saved, next, fields).map((i) => [i.tierIndex, i.label, i.kind, i.value])).toEqual([
      [0, "국세환급액 수수료율", "rate", 300],
      [0, "예상 수수료", "amount", 11_000_000_000],
      [0, "배분율", "rate", 120],
    ]);
  });
  it("모양만 다른 같은 값(글자 → 숫자)은 바뀐 것이 아니다", () => {
    expect(newLargeValues([tier("a", { 환급액: "20,000,000,000" })], [tier("a", { 환급액: 20_000_000_000 })], fields)).toEqual([]);
  });
  it("차수는 순서가 아니라 id 로 맞춘다 — 앞 차수를 지워도 묻지 않고, 새 차수의 큰 값은 묻는다", () => {
    const saved = [tier("a", { 환급액: 1 }), tier("b", { 환급액: 20_000_000_000 })];
    expect(newLargeValues(saved, [saved[1]], fields)).toEqual([]);
    expect(newLargeValues(saved, [...saved, tier("c", { 요율: 101 })], fields).map((i) => [i.tierIndex, i.key])).toEqual([[2, "요율"]]);
  });
  it("수식 칸에 남은 옛 계산값은 저장 대상이 아니라 보지 않는다", () => {
    expect(newLargeValues([], [tier("a", { 예상: 99_000_000_000 })], fields)).toEqual([]);
  });
});

describe("창이 떠 있는 동안 새 값이 들어온 뒤의 저장", () => {
  it("이번에 바꾼 칸만 새 값 위에 얹는다 — 남이 고친 칸과 새 차수를 옛 값으로 덮지 않는다", () => {
    const base = [tier("a", { 요율: 30, 메모: "옛", _ovr_예상: 5 })];
    const next = [tier("a", { 요율: 300, 메모: "옛" })];
    const current = [tier("a", { 요율: 30, 메모: "남이 고침", _ovr_예상: 5 }), tier("b", { 요율: 10 })];
    expect(rebaseTierEdit(base, next, current)).toEqual([tier("a", { 요율: 300, 메모: "남이 고침" }), tier("b", { 요율: 10 })]);
  });
  it("이번에 새로 넣은 차수는 뒤에 붙고, 그사이 지워진 차수는 되살리지 않는다", () => {
    const base = [tier("a", { 요율: 1 }), tier("b", { 요율: 2 })];
    const next = [tier("a", { 요율: 300 }), tier("b", { 요율: 2 }), tier("c", { 요율: 200 })];
    expect(rebaseTierEdit(base, next, [tier("b", { 요율: 2 })]).map((t) => t.id)).toEqual(["b", "c"]);
  });
});
