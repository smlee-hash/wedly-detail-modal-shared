import { describe, expect, it } from "vitest";
import { formFromAnswers, type ChecklistForm } from "../form-state";
import {
  addRow,
  cleanCountText,
  dropBlankRows,
  joinMonth,
  parseCountText,
  pickRowOption,
  removeRow,
  rowErrorKey,
  setRowText,
  splitMonth,
} from "../rows";
import { CERT, LOAN_V1, NOW, POLICY_V1, policyAnswersV1, questionOf } from "./specs";

const LOANS = questionOf(POLICY_V1, "loans");
const blank = (): ChecklistForm => formFromAnswers(POLICY_V1, null, NOW);
const rowsOf = (f: ChecklistForm) => f.rows?.loans ?? [];

describe("줄 더하기·지우기", () => {
  it("빈 줄을 더하고 정한 줄만 지운다 — 원래 폼은 그대로 둔다", () => {
    const start = blank();
    let f = addRow(addRow(start, LOANS), LOANS);
    expect(rowsOf(start)).toEqual([]);
    expect(rowsOf(f)).toHaveLength(2);
    expect(rowsOf(f)[0]).toEqual({ place: "", borrowed: "", left: "", borrowedAt: "" });
    f = pickRowOption(f, LOANS, 1, "place", "bank");
    f = removeRow(f, LOANS, 0);
    expect(rowsOf(f).map((r) => r.place)).toEqual(["bank"]);
  });

  it("정해진 줄 수(20)까지만 더한다", () => {
    let f = blank();
    for (let i = 0; i < 25; i += 1) f = addRow(f, LOANS);
    expect(rowsOf(f)).toHaveLength(20);
  });

  it("없는 줄을 고치거나 지우라고 하면 폼이 그대로다", () => {
    const f = addRow(blank(), LOANS);
    expect(setRowText(f, LOANS, 3, "left", "1")).toBe(f);
    expect(removeRow(f, LOANS, 3)).toBe(f);
    expect(removeRow(f, LOANS, -1)).toBe(f);
  });
});

describe("줄 안의 칸", () => {
  it("선택지를 고르고, 같은 것을 다시 누르면 풀린다", () => {
    let f = addRow(blank(), LOANS);
    f = pickRowOption(f, LOANS, 0, "place", "policy");
    expect(rowsOf(f)[0].place).toBe("policy");
    f = pickRowOption(f, LOANS, 0, "place", "bank");
    expect(rowsOf(f)[0].place).toBe("bank");
    f = pickRowOption(f, LOANS, 0, "place", "bank");
    expect(rowsOf(f)[0].place).toBe("");
  });

  it("고르기 칸이 아닌 칸에 고르기를 하면 폼이 그대로다 — 숫자 칸에 「모름」 같은 글자를 넣을 길이 없다", () => {
    const f = setRowText(addRow(blank(), LOANS), LOANS, 0, "left", "4200");
    expect(pickRowOption(f, LOANS, 0, "left", "unknown")).toBe(f);
    expect(rowsOf(f)[0].left).toBe("4200");
  });

  it("년과 월을 한 글자로 묶고 다시 나눈다", () => {
    expect(joinMonth("2023", "5")).toBe("2023-5");
    expect(joinMonth("2023", "")).toBe("2023");
    expect(joinMonth("", "5")).toBe("-5");
    expect(joinMonth("", "")).toBe("");
    expect(splitMonth("2023-05")).toEqual({ year: "2023", month: "05" });
    expect(splitMonth("2023")).toEqual({ year: "2023", month: "" });
    expect(splitMonth("-5")).toEqual({ year: "", month: "5" });
    expect(splitMonth("")).toEqual({ year: "", month: "" });
  });
});

describe("빈 줄 버리기", () => {
  it("아무것도 안 적은 줄만 버리고, 버릴 것이 없으면 같은 폼을 돌려준다", () => {
    const filled = formFromAnswers(POLICY_V1, policyAnswersV1({ rows: { loans: [LOAN_V1] } }), NOW);
    expect(dropBlankRows(POLICY_V1, filled)).toBe(filled);
    const f = addRow(filled, LOANS);
    const spaced = setRowText(f, LOANS, 1, "left", "   ");
    expect(rowsOf(dropBlankRows(POLICY_V1, spaced))).toEqual(rowsOf(filled));
  });

  it("여러 줄 질문이 없는 질문지는 폼을 그대로 돌려준다", () => {
    const f = formFromAnswers(CERT, null, NOW);
    expect(dropBlankRows(CERT, f)).toBe(f);
    expect("rows" in f).toBe(false);
  });
});

it("줄 안 칸의 오류 이름은 서버와 같이 0부터 센다", () => {
  expect(rowErrorKey(LOANS, 0, "borrowedAt")).toBe("loans.0.borrowedAt");
});

describe("숫자 칸에 적은 글 다듬기 — 금액이 조용히 다른 숫자로 바뀌지 않는다", () => {
  it.each([
    ["", ""],
    ["5000", "5000"],
    ["1,000,000", "1000000"],
    [" 12 000 ", "12000"],
    ["5,000\n", "5000"],
  ])("쉼표와 빈칸만 뺀다: %j → %j", (text, want) => {
    expect(cleanCountText(text)).toBe(want);
  });

  it.each(["1억 500만원", "2억", "3250.5", "5,000.00", "-500", "５０００", "약 3000"])(
    "숫자 아닌 글자가 섞이면 적은 글을 그대로 두고 저장 때 오류를 낸다: %j",
    (text) => {
      expect(cleanCountText(text)).toBe(text);
      expect(parseCountText(cleanCountText(text), { min: 0, max: 99999999 }, "policy-fund")).toEqual({
        value: null,
        error: "0에서 99999999 사이 숫자로 적어 주세요.",
      });
    },
  );
});
