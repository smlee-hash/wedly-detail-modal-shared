import { describe, expect, it } from "vitest";
import { formFromAnswers, type ChecklistForm } from "../form-state";
import {
  addRow,
  dropBlankRows,
  joinMonth,
  pickRowOption,
  removeRow,
  rowErrorKey,
  setRowText,
  splitMonth,
  toggleRowUnknown,
} from "../rows";
import { CERT, LOAN, NOW, POLICY, policyAnswers, questionOf } from "./specs";

const LOANS = questionOf(POLICY, "loans");
const blank = (): ChecklistForm => formFromAnswers(POLICY, null, NOW);
const rowsOf = (f: ChecklistForm) => f.rows?.loans ?? [];

describe("줄 더하기·지우기", () => {
  it("빈 줄을 더하고 정한 줄만 지운다 — 원래 폼은 그대로 둔다", () => {
    const start = blank();
    let f = addRow(addRow(start, LOANS), LOANS);
    expect(rowsOf(start)).toEqual([]);
    expect(rowsOf(f)).toHaveLength(2);
    expect(rowsOf(f)[0]).toEqual({ who: "", lender: "", borrowedAt: "", left: "", source: "", agency: "" });
    f = setRowText(f, LOANS, 1, "lender", "예시은행");
    f = removeRow(f, LOANS, 0);
    expect(rowsOf(f).map((r) => r.lender)).toEqual(["예시은행"]);
  });

  it("정해진 줄 수(20)까지만 더한다", () => {
    let f = blank();
    for (let i = 0; i < 25; i += 1) f = addRow(f, LOANS);
    expect(rowsOf(f)).toHaveLength(20);
  });

  it("없는 줄을 고치거나 지우라고 하면 폼이 그대로다", () => {
    const f = addRow(blank(), LOANS);
    expect(setRowText(f, LOANS, 3, "lender", "가")).toBe(f);
    expect(removeRow(f, LOANS, 3)).toBe(f);
    expect(removeRow(f, LOANS, -1)).toBe(f);
  });
});

describe("줄 안의 칸", () => {
  it("선택지를 고르고, 같은 것을 다시 누르면 풀린다", () => {
    let f = addRow(blank(), LOANS);
    f = pickRowOption(f, LOANS, 0, "source", "gov");
    expect(rowsOf(f)[0].source).toBe("gov");
    f = pickRowOption(f, LOANS, 0, "source", "bank");
    expect(rowsOf(f)[0].source).toBe("bank");
    f = pickRowOption(f, LOANS, 0, "source", "bank");
    expect(rowsOf(f)[0].source).toBe("");
  });

  it("「모름」을 켜면 숫자를 지우고, 끄면 빈칸이다", () => {
    let f = setRowText(addRow(blank(), LOANS), LOANS, 0, "left", "4200");
    f = toggleRowUnknown(f, LOANS, 0, "left");
    expect(rowsOf(f)[0].left).toBe("unknown");
    f = toggleRowUnknown(f, LOANS, 0, "left");
    expect(rowsOf(f)[0].left).toBe("");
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
    const filled = formFromAnswers(POLICY, policyAnswers({ rows: { loans: [LOAN] } }), NOW);
    expect(dropBlankRows(POLICY, filled)).toBe(filled);
    const f = addRow(filled, LOANS);
    const spaced = setRowText(f, LOANS, 1, "lender", "   ");
    expect(rowsOf(dropBlankRows(POLICY, spaced))).toEqual(rowsOf(filled));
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
