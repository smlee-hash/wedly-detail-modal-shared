import { describe, expect, it } from "vitest";
import { isChecklistSaved, isChecklistSpec, parseChecklistAnswers, parseChecklistShared } from "../guards";
import { CERT, LOAN, LOAN_V1, POLICY, POLICY_V1, certSaved, policyAnswers, policyAnswersV1, policySavedV1 } from "./specs";

type Loose = Record<string, unknown>;
const copy = (v: unknown) => JSON.parse(JSON.stringify(v)) as Loose;

/** 정책자금 질문지를 복사해 질문 하나를 바꾼다 — 기본은 옛 1판, 2판은 셋째 값으로 준다. */
function policyWith(id: string, patch: Loose, base: unknown = POLICY_V1): Loose {
  const spec = copy(base);
  for (const g of spec.groups as Loose[]) {
    for (const q of g.questions as Loose[]) if (q.id === id) Object.assign(q, patch);
  }
  return spec;
}

describe("isChecklistSpec — 정책자금", () => {
  it("리포트 앱이 주는 정책자금 질문지를 받는다", () => {
    expect(isChecklistSpec(POLICY_V1)).toBe(true);
  });

  it("모르는 종류는 거절한다", () => {
    expect(isChecklistSpec({ ...copy(POLICY_V1), kind: "employment" })).toBe(false);
    expect(isChecklistSpec({ ...copy(POLICY_V1), kind: 1 })).toBe(false);
    expect(isChecklistSpec({ ...copy(POLICY_V1), kind: null })).toBe(false);
  });

  it("종류를 빼면 기업인증 규칙으로 보아 정책자금 질문지를 거절한다", () => {
    const spec = copy(POLICY_V1);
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
    const twice = { id: "a", say: "가", type: "month" };
    expect(isChecklistSpec(policyWith("loans", { fields: [twice, twice] }))).toBe(false);
    // 흐린 예 글(hint)은 글 칸에만, 글자로만 받는다
    expect(isChecklistSpec(policyWith("loans", { fields: [{ id: "a", say: "가", type: "text", hint: "예: 대표님" }] }))).toBe(true);
    expect(isChecklistSpec(policyWith("loans", { fields: [{ id: "a", say: "가", type: "text", hint: 3 }] }))).toBe(false);
    expect(isChecklistSpec(policyWith("loans", { fields: [{ id: "a", say: "가", type: "month", hint: "예" }] }))).toBe(false);
  });

  it("미리 펼치는 빈 줄 수(blankRows)는 0 이상 최대 줄 수 이하의 정수만 받는다", () => {
    expect(isChecklistSpec(policyWith("loans", { blankRows: 0 }))).toBe(true);
    expect(isChecklistSpec(policyWith("loans", { blankRows: 1 }))).toBe(true);
    expect(isChecklistSpec(policyWith("loans", { blankRows: -1 }))).toBe(false);
    expect(isChecklistSpec(policyWith("loans", { blankRows: 1.5 }))).toBe(false);
    expect(isChecklistSpec(policyWith("loans", { blankRows: "1" }))).toBe(false);
    expect(isChecklistSpec(policyWith("loans", { blankRows: 21, maxRows: 20 }))).toBe(false);
  });

  it("「모름」 칸(unknown)은 정책자금 숫자 질문에만 짧은 글로 받고, 줄 안 숫자 칸에는 받지 않는다", () => {
    expect(isChecklistSpec(policyWith("score", { unknown: "모름" }))).toBe(true);
    expect(isChecklistSpec(policyWith("score", { unknown: 1 }))).toBe(false);
    expect(isChecklistSpec(policyWith("score", { unknown: "가".repeat(41) }))).toBe(false);
    expect(isChecklistSpec(policyWith("loans", { fields: [{ id: "a", say: "가", type: "int", unknown: "모름" }] }))).toBe(false);
    expect(isChecklistSpec(policyWith("loans", { fields: [{ id: "a", say: "가", type: "int", min: 0, max: 9 }] }))).toBe(true);
  });

  it("여러 줄 질문이 아닌데 칸이 없거나, 사전에 없는 칸·모르는 질문 종류면 거절한다", () => {
    expect(isChecklistSpec(policyWith("score", { cells: [] }))).toBe(false);
    expect(isChecklistSpec(policyWith("score", { cells: ["loan.none"] }))).toBe(false);
    expect(isChecklistSpec(policyWith("score", { type: "slider" }))).toBe(false);
    expect(isChecklistSpec(policyWith("overdue", { options: [{ label: "가", set: { "credit.overdue": "" } }] }))).toBe(false);
  });
});

describe("isChecklistSpec — 정책자금 2판(대표님 PDF 12/17)", () => {
  it("리포트 앱이 주는 2판 질문지(머리 칸 넷·밑줄 칸·「모름」 숫자 칸·빈 줄 하나)를 받는다", () => {
    expect(isChecklistSpec(POLICY)).toBe(true);
    expect(POLICY.version).toBe("policy-fund-v2");
    expect(POLICY.header.map((h) => h.id)).toEqual(["staff", "contactName", "position", "phone"]);
  });

  it("글 질문(text)은 칸이 하나여야 하고, 흐린 예 글은 글자만 받는다", () => {
    expect(isChecklistSpec(policyWith("left", { cells: ["loan.left", "loan.has"] }, POLICY))).toBe(false);
    expect(isChecklistSpec(policyWith("left", { hint: 1 }, POLICY))).toBe(false);
    expect(isChecklistSpec(policyWith("left", { hint: undefined }, POLICY))).toBe(true);
  });

  it("흐린 예 글은 글 질문이 아니면 거절한다", () => {
    expect(isChecklistSpec(policyWith("overdue", { hint: "예" }, POLICY))).toBe(false);
    expect(isChecklistSpec(policyWith("score", { hint: "예" }, POLICY))).toBe(false);
  });

  it("기업인증은 글 질문·「모름」 숫자 칸을 받지 않는다", () => {
    const text = copy(CERT);
    (((text.groups as Loose[])[0].questions as Loose[])[2] as Loose).type = "text";
    expect(isChecklistSpec(text)).toBe(false);
    const unknown = copy(CERT);
    (((unknown.groups as Loose[])[0].questions as Loose[])[2] as Loose).unknown = "모름";
    expect(isChecklistSpec(unknown)).toBe(false);
  });
});

describe("isChecklistSpec — 이어지는 질문·함께 받는 값(정책자금)", () => {
  it("서버가 주는 정책자금 질문지(when·keepOthers·alsoAccept·여러 칸을 적는 「아니오」·빈 묶음 제목)를 받는다", () => {
    expect(isChecklistSpec(POLICY_V1)).toBe(true);
    const spec = copy(POLICY_V1);
    expect((spec.groups as Loose[])[0].title).toBe("");
  });

  it("조건(when)의 모양이 틀리면 거절한다", () => {
    for (const when of [
      { cell: "loan.none", value: "yes" },
      { cell: "loan.has", value: "" },
      { cell: "loan.has", value: "가".repeat(41) },
      { cell: "loan.has" },
      { value: "yes" },
      { cell: 1, value: "yes" },
      { cell: "loan.has", value: 1 },
      "loan.has",
      null,
      [],
    ]) {
      expect(isChecklistSpec(policyWith("loans", { when }))).toBe(false);
    }
  });

  it("조건이 가리키는 칸이 앞쪽 질문의 칸이 아니면 거절한다 — 화면이 그릴 자리가 없다", () => {
    // 뒤쪽 질문의 칸
    expect(isChecklistSpec(policyWith("loans", { when: { cell: "credit.score", value: "yes" } }))).toBe(false);
    // 이어지는 질문 자기 칸 — 앞 질문(arrears)의 칸은 arrears.has 하나뿐이다
    expect(isChecklistSpec(policyWith("arrearsKind", { when: { cell: "arrears.nationalTax", value: "yes" } }))).toBe(false);
    const reordered = copy(POLICY_V1);
    ((reordered.groups as Loose[])[0].questions as Loose[]).reverse();
    expect(isChecklistSpec(reordered)).toBe(false);
  });

  it("keepOthers 는 정책자금의 여러 개 고르기에만, 참·거짓 값으로 받는다", () => {
    expect(isChecklistSpec(policyWith("arrearsKind", { keepOthers: false }))).toBe(true);
    expect(isChecklistSpec(policyWith("arrearsKind", { keepOthers: "true" }))).toBe(false);
    expect(isChecklistSpec(policyWith("arrearsKind", { keepOthers: 1 }))).toBe(false);
    expect(isChecklistSpec(policyWith("hasLoan", { keepOthers: true }))).toBe(false);
    expect(isChecklistSpec(policyWith("score", { keepOthers: true }))).toBe(false);
  });

  it("alsoAccept 는 정책자금의 여러 개 고르기에만, 짧은 글자 목록으로 받는다", () => {
    expect(isChecklistSpec(policyWith("arrearsKind", { alsoAccept: [] }))).toBe(true);
    expect(isChecklistSpec(policyWith("arrearsKind", { alsoAccept: ["unknown", "past"] }))).toBe(true);
    for (const alsoAccept of [[1], "unknown", [""], ["가".repeat(41)], null, {}, [null]]) {
      expect(isChecklistSpec(policyWith("arrearsKind", { alsoAccept }))).toBe(false);
    }
    // 한 개 고르기·숫자 질문에는 없는 모양
    expect(isChecklistSpec(policyWith("arrears", { alsoAccept: ["unknown"] }))).toBe(false);
    expect(isChecklistSpec(policyWith("score", { alsoAccept: ["unknown"] }))).toBe(false);
  });

  it("한 선택지가 여러 칸을 적는 한 개 고르기(「아니오」)는 정책자금이 받되, 칸 사전에 없는 칸은 거절한다", () => {
    const no = ((policyWith("arrears", {}).groups as Loose[])[0].questions as Loose[]).find((q) => q.id === "arrears");
    expect(Object.keys((no!.options as Loose[])[1].set as Loose)).toHaveLength(4);
    const options = [{ label: "예", set: { "arrears.has": "yes" } }, { label: "아니오", set: { "arrears.has": "no", "arrears.gone": "no" } }];
    expect(isChecklistSpec(policyWith("arrears", { options }))).toBe(false);
  });
});

describe("isChecklistSpec — 기업인증에 정책자금 전용 모양이 오면 거절한다", () => {
  const certWith = (index: number, patch: Loose): Loose => {
    const spec = copy(CERT);
    Object.assign(((spec.groups as Loose[])[0].questions as Loose[])[index], patch);
    return spec;
  };

  it("when·keepOthers·alsoAccept 가 있으면 거절한다", () => {
    expect(isChecklistSpec(certWith(1, { when: { cell: "arrears.wage", value: "yes" } }))).toBe(false);
    expect(isChecklistSpec(certWith(1, { keepOthers: true }))).toBe(false);
    expect(isChecklistSpec(certWith(1, { alsoAccept: ["unknown"] }))).toBe(false);
    expect(isChecklistSpec(certWith(0, { alsoAccept: ["unknown"] }))).toBe(false);
    expect(isChecklistSpec(CERT)).toBe(true);
  });

  it("한 개 고르기의 한 선택지가 여러 칸을 적으면 거절하지만, 여러 개 고르기의 「없음」은 전과 같이 받는다", () => {
    const options = [
      { label: "예", set: { "arrears.wage": "yes" } },
      { label: "아니오", set: { "arrears.wage": "no", "arrears.localTax": "no" } },
    ];
    expect(isChecklistSpec(certWith(0, { options }))).toBe(false);
    const none = ((copy(CERT).groups as Loose[])[0].questions as Loose[])[1].options as Loose[];
    expect(Object.keys(none[2].set as Loose)).toHaveLength(2);
    expect(isChecklistSpec(CERT)).toBe(true);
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
    const loans = (copy(POLICY_V1).groups as Loose[])[0].questions as Loose[];
    ((rows.groups as Loose[])[0].questions as Loose[]).push(loans[1]);
    expect(isChecklistSpec(rows)).toBe(false);
  });
});

describe("parseChecklistAnswers", () => {
  it("정책자금 답은 줄까지 그대로 돌려주고 머리 칸을 붙이지 않는다", () => {
    const answers = policyAnswersV1({ values: { "credit.overdue": "yes", "arrears.localTax": "unknown" }, rows: { loans: [LOAN_V1, { place: "policy", left: 0 }] } });
    expect(parseChecklistAnswers(answers)).toEqual(answers);
  });

  it("줄·칸의 모양이 틀린 값은 뺀다", () => {
    const parsed = parseChecklistAnswers({
      version: "policy-fund-v1",
      values: { "credit.score": { a: 1 }, "loan.has": "가".repeat(41), "arrears.localTax": "yes" },
      rows: { loans: [{ borrowed: 5, place: [1], badObj: { x: 1 }, left: Number.NaN }, "줄 아님"], bad: "목록 아님" },
    });
    expect(parsed).toEqual({
      version: "policy-fund-v1",
      values: { "arrears.localTax": "yes" },
      rows: { loans: [{ borrowed: 5 }] },
    });
  });

  it("정책자금 2판 답은 머리 칸 넷을 글자일 때만 남긴다(40자까지)", () => {
    const answers = policyAnswers({
      staff: "김사무",
      contactName: "홍길동",
      position: "대표",
      phone: "010-1234-5678",
      values: { "loan.left": "3,000만원", "credit.score": "unknown" },
      rows: { loans: [LOAN] },
    });
    expect(parseChecklistAnswers(answers)).toEqual(answers);
    const parsed = parseChecklistAnswers({ ...answers, staff: 3, contactName: null, position: "가".repeat(41), checkedAt: "2026-12-17" });
    expect(parsed).toEqual({ version: "policy-fund-v2", phone: "010-1234-5678", values: answers.values, rows: answers.rows });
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
    expect(isChecklistSaved(policySavedV1())).toBe(true);
    expect(isChecklistSaved({ ...policySavedV1(), savedAt: 1 })).toBe(false);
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
