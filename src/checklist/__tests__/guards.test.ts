import { describe, expect, it } from "vitest";
import { isChecklistSaved, isChecklistSpec, parseChecklistAnswers, parseChecklistShared } from "../guards";
import { CERT, LOAN, POLICY, certSaved, policyAnswers, policySaved } from "./specs";

type Loose = Record<string, unknown>;
const copy = (v: unknown) => JSON.parse(JSON.stringify(v)) as Loose;

/** 정책자금 질문지를 복사해 질문 하나를 바꾼다. */
function policyWith(id: string, patch: Loose): Loose {
  const spec = copy(POLICY);
  for (const g of spec.groups as Loose[]) {
    for (const q of g.questions as Loose[]) if (q.id === id) Object.assign(q, patch);
  }
  return spec;
}

describe("isChecklistSpec — 정책자금", () => {
  it("리포트 앱이 주는 정책자금 질문지를 받는다", () => {
    expect(isChecklistSpec(POLICY)).toBe(true);
  });

  it("모르는 종류는 거절한다", () => {
    expect(isChecklistSpec({ ...copy(POLICY), kind: "employment" })).toBe(false);
    expect(isChecklistSpec({ ...copy(POLICY), kind: 1 })).toBe(false);
    expect(isChecklistSpec({ ...copy(POLICY), kind: null })).toBe(false);
  });

  it("종류를 빼면 기업인증 규칙으로 보아 정책자금 질문지를 거절한다", () => {
    const spec = copy(POLICY);
    delete spec.kind;
    expect(isChecklistSpec(spec)).toBe(false);
  });

  it("여러 줄 질문의 모양이 틀리면 거절한다", () => {
    expect(isChecklistSpec(policyWith("loans", { list: "" }))).toBe(false);
    expect(isChecklistSpec(policyWith("loans", { rowLabel: undefined }))).toBe(false);
    expect(isChecklistSpec(policyWith("loans", { addLabel: 3 }))).toBe(false);
    expect(isChecklistSpec(policyWith("loans", { maxRows: 0 }))).toBe(false);
    expect(isChecklistSpec(policyWith("loans", { maxRows: 1.5 }))).toBe(false);
    expect(isChecklistSpec(policyWith("loans", { fields: [] }))).toBe(false);
    expect(isChecklistSpec(policyWith("loans", { fields: [{ id: "a", say: "가", type: "file" }] }))).toBe(false);
    expect(isChecklistSpec(policyWith("loans", { fields: [{ id: "a", say: "가", type: "one" }] }))).toBe(false);
    expect(isChecklistSpec(policyWith("loans", { fields: [{ id: "a", say: "가", type: "one", options: [{ label: "나", value: 1 }] }] }))).toBe(false);
    expect(isChecklistSpec(policyWith("loans", { fields: [{ id: "a", say: "가", type: "int", max: "9" }] }))).toBe(false);
    const twice = { id: "a", say: "가", type: "text" };
    expect(isChecklistSpec(policyWith("loans", { fields: [twice, twice] }))).toBe(false);
  });

  it("여러 줄 질문이 아닌데 칸이 없거나, 사전에 없는 칸·모르는 질문 종류면 거절한다", () => {
    expect(isChecklistSpec(policyWith("cars", { cells: [] }))).toBe(false);
    expect(isChecklistSpec(policyWith("cars", { cells: ["loan.none"] }))).toBe(false);
    expect(isChecklistSpec(policyWith("cars", { type: "slider" }))).toBe(false);
    expect(isChecklistSpec(policyWith("overdue", { options: [{ label: "가", set: { "credit.overdue": "" } }] }))).toBe(false);
    expect(isChecklistSpec(policyWith("score", { unknown: 1 }))).toBe(false);
  });
});

describe("isChecklistSpec — 기업인증은 전과 같다", () => {
  it("종류가 없거나 cert 면 받는다", () => {
    expect(isChecklistSpec(CERT)).toBe(true);
    expect(isChecklistSpec({ ...copy(CERT), kind: "cert" })).toBe(true);
  });

  it("묶음 배지(target)가 없거나 yes·no·unknown 이 아닌 글자 값, choice 칸, rows 질문은 거절한다", () => {
    const noTarget = copy(CERT);
    delete (noTarget.groups as Loose[])[0].target;
    expect(isChecklistSpec(noTarget)).toBe(false);

    const past = copy(CERT);
    const q = ((past.groups as Loose[])[0].questions as Loose[])[0];
    q.options = [{ label: "예전에", set: { "arrears.wage": "past" } }];
    expect(isChecklistSpec(past)).toBe(false);

    const choice = copy(CERT);
    (choice.cells as Loose[])[0].kind = "choice";
    expect(isChecklistSpec(choice)).toBe(false);

    const rows = copy(CERT);
    const loans = (copy(POLICY).groups as Loose[])[0].questions as Loose[];
    ((rows.groups as Loose[])[0].questions as Loose[]).push(loans[1]);
    expect(isChecklistSpec(rows)).toBe(false);
  });
});

describe("parseChecklistAnswers", () => {
  it("정책자금 답은 줄까지 그대로 돌려주고 머리 칸을 붙이지 않는다", () => {
    const answers = policyAnswers({ values: { "credit.overdue": "past", "credit.score": "unknown" }, rows: { loans: [LOAN, { who: "ceo", left: "unknown" }] } });
    expect(parseChecklistAnswers(answers)).toEqual(answers);
  });

  it("줄·칸의 모양이 틀린 값은 뺀다", () => {
    const parsed = parseChecklistAnswers({
      version: "policy-fund-v1",
      values: { "loan.cars": 1, "credit.score": { a: 1 }, "loan.has": "가".repeat(41) },
      rows: { loans: [{ who: "ceo", lender: ["x"], left: Number.NaN }, "줄 아님"], bad: "목록 아님" },
    });
    expect(parsed).toEqual({
      version: "policy-fund-v1",
      values: { "loan.cars": 1 },
      rows: { loans: [{ who: "ceo" }] },
    });
  });

  it("rows 가 없는 답은 전과 같이 yes·no·unknown·숫자만 받고 머리 칸을 채운다", () => {
    expect(parseChecklistAnswers({ version: "cert-checklist-v2", values: { a: "yes", b: "past", c: 3 } })).toEqual({
      version: "cert-checklist-v2",
      checkedAt: null,
      staff: null,
      values: { a: "yes", c: 3 },
    });
    expect(parseChecklistAnswers({ version: "v", values: {}, rows: [] })).toEqual({ version: "v", checkedAt: null, staff: null, values: {} });
    expect(parseChecklistAnswers({ values: {}, rows: {} })).toBeNull();
  });
});

describe("isChecklistSaved", () => {
  it("정책자금 기록은 리포트 상태가 없어도 받는다", () => {
    expect(isChecklistSaved(policySaved())).toBe(true);
    expect(isChecklistSaved({ ...policySaved(), savedAt: 1 })).toBe(false);
  });

  it("기업인증 기록은 리포트 상태가 있어야 한다", () => {
    expect(isChecklistSaved(certSaved())).toBe(true);
    expect(isChecklistSaved(certSaved({ report: undefined }))).toBe(false);
  });
});

describe("parseChecklistShared", () => {
  it("값과 시각이 있으면 돌려준다", () => {
    const shared = { values: { "arrears.localTax": "yes", "arrears.socialIns": null }, at: "2026-12-16T14:05:00.000Z" };
    expect(parseChecklistShared(shared)).toEqual(shared);
  });

  it("모양이 틀리거나 남는 값이 없으면 null 이다", () => {
    expect(parseChecklistShared(undefined)).toBeNull();
    expect(parseChecklistShared(null)).toBeNull();
    expect(parseChecklistShared({ values: { a: "yes" } })).toBeNull();
    expect(parseChecklistShared({ values: { a: "yes" }, at: "" })).toBeNull();
    expect(parseChecklistShared({ values: [], at: "2026-12-16T14:05:00.000Z" })).toBeNull();
    expect(parseChecklistShared({ values: { a: {} }, at: "2026-12-16T14:05:00.000Z" })).toBeNull();
  });
});
