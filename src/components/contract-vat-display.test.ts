import { describe, expect, it } from "vitest";
import type { FieldDef } from "@wedly/ui-shared";
import {
  CONTRACT_VAT_TIER_KEY,
  CONTRACT_VAT_TIER_LABEL,
  contractAmountIncludingVat,
  withContractVatDisplayLayout,
} from "./contract-vat-display";

const f = (key: string, label = key, type: FieldDef["type"] = "text"): FieldDef => ({ key, label, type });

describe("contractAmountIncludingVat", () => {
  it("공급가 × 1.1 을 원 단위 반올림으로 계산한다", () => {
    expect(contractAmountIncludingVat(1_000_000)).toBe(1_100_000);
    expect(contractAmountIncludingVat("1,000,000원")).toBe(1_100_000);
    expect(contractAmountIncludingVat(0)).toBe(0);
    expect(contractAmountIncludingVat(-1_000_000)).toBe(-1_100_000);
    expect(contractAmountIncludingVat(null)).toBeNull();
    expect(contractAmountIncludingVat("")).toBeNull();
    expect(contractAmountIncludingVat("없음")).toBeNull();
  });
});

describe("withContractVatDisplayLayout", () => {
  it("화면 표시 이름은 「계약금(VAT 포함)」이다 (42a7 12/23 이아영)", () => {
    expect(CONTRACT_VAT_TIER_LABEL).toBe("계약금(VAT 포함)");
  });

  it("옛 이름·새 이름 어느 쪽으로든 이미 저장된 포함 칸이 있으면 또 끼워 넣지 않는다", () => {
    for (const label of ["계약금(부가세 포함)", "계약금 (VAT 포함)"]) {
      const visible = { fields: [f("계약금", "계약금", "number"), f("custom_vat", label, "formula")], rowLayout: [1, 1] };
      expect(withContractVatDisplayLayout(visible, true, false)).toBe(visible);
    }
  });

  it("꺼져 있거나 계약금 칸이 없거나 이미 부가세 포함 칸이 있으면 그대로 돌려준다", () => {
    const base = { fields: [f("계약일", "계약일", "date"), f("계약금", "계약금", "number")], rowLayout: [2] };
    expect(withContractVatDisplayLayout(base, false, false)).toBe(base);
    const noContract = { fields: [f("계약일", "계약일", "date")], rowLayout: [1] };
    expect(withContractVatDisplayLayout(noContract, true, false)).toBe(noContract);
    const already = {
      fields: [f("계약금", "계약금", "number"), f("custom_vat", "계약금(부가세 포함)", "formula")],
      rowLayout: [2],
    };
    expect(withContractVatDisplayLayout(already, true, false)).toBe(already);
  });

  it("세로 1열 배치(rowLayout 없음)면 계약금 바로 뒤에 1열로 끼워 넣는다", () => {
    const base = { fields: [f("계약일"), f("계약금", "계약금", "number"), f("담당자")], rowLayout: [1, 1, 1] };
    const out = withContractVatDisplayLayout(base, true, true);
    expect(out.fields.map((x) => x.key)).toEqual(["계약일", "계약금", CONTRACT_VAT_TIER_KEY, "담당자"]);
    expect(out.fields[2].label).toBe(CONTRACT_VAT_TIER_LABEL);
    expect(out.rowLayout).toEqual([1, 1, 1, 1]);
  });

  it("2칸 줄에 계약금이 있으면 그 줄만 3칸으로 넓혀 다른 줄 묶음을 밀지 않는다", () => {
    const base = {
      fields: [f("계약일"), f("계약금", "계약금", "number"), f("담당자"), f("컨설팅담당")],
      rowLayout: [2, 2],
    };
    const out = withContractVatDisplayLayout(base, true, false);
    expect(out.fields.map((x) => x.key)).toEqual(["계약일", "계약금", CONTRACT_VAT_TIER_KEY, "담당자", "컨설팅담당"]);
    expect(out.rowLayout).toEqual([3, 2]);
  });

  it("3칸 줄에 계약금이 있으면 계약금과 부가세 포함 칸이 같은 줄에 나란히 남고 다른 줄은 밀리지 않는다", () => {
    const cases: Array<[FieldDef[], number[]]> = [
      [[f("계약금"), f("b"), f("c"), f("d")], [2, 2, 1]],
      [[f("a"), f("계약금"), f("c"), f("d")], [3, 1, 1]],
      [[f("a"), f("b"), f("계약금"), f("d")], [2, 2, 1]],
    ];
    for (const [fields, expectedLayout] of cases) {
      const out = withContractVatDisplayLayout({ fields, rowLayout: [3, 1] }, true, false);
      expect(out.rowLayout).toEqual(expectedLayout);
      const idx = out.fields.findIndex((x) => x.key === "계약금");
      expect(out.fields[idx + 1]?.key).toBe(CONTRACT_VAT_TIER_KEY);
    }
  });
});
