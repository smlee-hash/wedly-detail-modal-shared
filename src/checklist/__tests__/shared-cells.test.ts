// 다른 체크리스트를 저장한 뒤 새로 불러왔을 때 — 정말 바뀐 함께 쓰는 답만 고른다.
import { describe, expect, it } from "vitest";
import { applySharedValues, formFromAnswers } from "../form-state";
import { changedShared } from "../shared-cells";
import type { ChecklistSaved, ChecklistShared, ChecklistValue } from "../types";
import { NOW, POLICY_V1, policyAnswersV1, policySavedV1 } from "./specs";

const LOCAL = "arrears.localTax";
const SOCIAL = "arrears.socialIns";
const CELLS = ["arrears.has", "arrears.nationalTax", LOCAL, SOCIAL];
const T1 = "2026-12-17T01:00:00.000Z";
const T2 = "2026-12-17T02:00:00.000Z";

const shared = (at: string, values: Record<string, ChecklistValue>): ChecklistShared => ({ at, values });
const saved = (values: Record<string, ChecklistValue>): ChecklistSaved => policySavedV1({ answers: policyAnswersV1({ values }) });
const NONE = { [LOCAL]: "no", [SOCIAL]: "no" };

describe("저장 기록이 없을 때 — 함께 쓰는 답끼리 견준다", () => {
  it("기업인증을 다시 저장해도 체납 답이 그대로면 바뀐 것이 없다(시각만 다르다)", () => {
    expect(changedShared(POLICY_V1, { saved: null, shared: shared(T1, NONE) }, { saved: null, shared: shared(T2, NONE) })).toBeNull();
  });

  it("그래서 저장하지 않은 「예」·「지방세」가 그대로 남는다", () => {
    const form = { ...formFromAnswers(POLICY_V1, null, NOW) };
    form.values = { ...form.values, "arrears.has": "yes", [LOCAL]: "yes", [SOCIAL]: "no" };
    const change = changedShared(POLICY_V1, { saved: null, shared: shared(T1, NONE) }, { saved: null, shared: shared(T2, NONE) });
    const after = applySharedValues(POLICY_V1, form, change);
    expect(CELLS.map((id) => after.values[id])).toEqual(["yes", null, "yes", "no"]);
  });

  it("바뀐 칸만 새 시각과 함께 돌려준다", () => {
    const change = changedShared(POLICY_V1, { saved: null, shared: shared(T1, NONE) }, { saved: null, shared: shared(T2, { [LOCAL]: "no", [SOCIAL]: "yes" }) });
    expect(change).toEqual({ at: T2, values: { [SOCIAL]: "yes" } });
  });

  it("처음 생긴 답과 지워진 답도 바뀐 것으로 본다", () => {
    expect(changedShared(POLICY_V1, { saved: null, shared: null }, { saved: null, shared: shared(T1, NONE) })).toEqual({ at: T1, values: NONE });
    expect(changedShared(POLICY_V1, { saved: null, shared: shared(T1, NONE) }, { saved: null, shared: null })).toEqual({
      at: T1,
      values: { [LOCAL]: null, [SOCIAL]: null },
    });
  });
});

describe("저장 기록이 있을 때 — 서버가 함께 쓰는 칸을 덮어 준 저장 기록끼리 견준다", () => {
  it("기업인증이 다른 칸만 고쳐 다시 저장했으면 바뀐 것이 없다", () => {
    const before = { saved: saved({ ...NONE }), shared: shared(T1, NONE) };
    const after = { saved: saved({ ...NONE }), shared: shared(T2, NONE) };
    expect(changedShared(POLICY_V1, before, after)).toBeNull();
  });

  it("기업인증이 답을 원래대로 돌려 shared 가 없어져도 바뀐 칸을 찾는다", () => {
    const before = { saved: saved({ ...NONE }), shared: shared(T1, NONE) };
    const after = { saved: saved({ [LOCAL]: "yes", [SOCIAL]: "no" }), shared: null };
    expect(changedShared(POLICY_V1, before, after)).toEqual({ at: T1, values: { [LOCAL]: "yes" } });
  });

  it("빈칸으로 바뀐 답은 null 로 담는다", () => {
    const before = { saved: saved({ ...NONE }), shared: null };
    const after = { saved: saved({ [LOCAL]: "no", [SOCIAL]: null }), shared: shared(T2, { [SOCIAL]: null }) };
    expect(changedShared(POLICY_V1, before, after)).toEqual({ at: T2, values: { [SOCIAL]: null } });
  });
});
