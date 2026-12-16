import { describe, expect, it } from "vitest";
import {
  answersFromForm,
  applySharedValues,
  buildChecklistPdfFilename,
  fieldErrorMap,
  formFromAnswers,
  isBlankAnswers,
  isOptionSelected,
  mergeAnswersIntoForm,
  pickOne,
  questionError,
  sanitizeFormForSpec,
  setIntText,
  summaryLine,
  toggleIntUnknown,
  toggleMany,
  type ChecklistForm,
} from "../form-state";
import { addRow, setRowText } from "../rows";
import type { ChecklistAnswers } from "../types";
import { CERT, LOAN, NOW, POLICY, certSaved, policyAnswers, policySaved, questionOf } from "./specs";

const LOANS = questionOf(POLICY, "loans");
const formOf = (over: Partial<ChecklistAnswers> = {}) => formFromAnswers(POLICY, policyAnswers(over), NOW);

function okAnswers(f: ChecklistForm): ChecklistAnswers {
  const r = answersFromForm(POLICY, f, NOW);
  if (!r.ok) throw new Error(JSON.stringify(r.fieldErrors));
  return r.answers;
}

function errorsOf(f: ChecklistForm) {
  const r = answersFromForm(POLICY, f, NOW);
  if (r.ok) throw new Error("오류가 있어야 합니다");
  return r.fieldErrors;
}

describe("정책자금 답 ↔ 폼", () => {
  it("저장된 답을 폼에 넣었다가 다시 꺼내면 글자까지 같다(빌린 돈 3줄)", () => {
    const answers = policyAnswers({
      values: {
        "loan.has": "yes",
        "loan.cars": 1,
        "credit.overdue": "past",
        "credit.score": "unknown",
        "arrears.nationalTax": "no",
        "arrears.localTax": "yes",
        "arrears.socialIns": null,
        "credit.guaranteeTrouble": "unknown",
      },
      rows: {
        loans: [
          LOAN,
          { who: "ceo", lender: "예시캐피탈", borrowedAt: "2024", left: "unknown", source: "capital", agency: null },
          { who: null, lender: null, borrowedAt: null, left: 0, source: null, agency: null },
        ],
      },
    });
    expect(okAnswers(formFromAnswers(POLICY, answers, NOW))).toEqual(answers);
  });

  it("머리 칸(확인 날짜·담당자) 없이 version·values·rows 만 담는다", () => {
    expect(Object.keys(okAnswers(formOf())).sort()).toEqual(["rows", "values", "version"]);
    expect(okAnswers(formFromAnswers(POLICY, null, NOW))).toEqual(policyAnswers());
  });

  it("정본에 없는 옛 칸·줄 칸·모르는 선택 값은 버린다", () => {
    const f = formFromAnswers(
      POLICY,
      { version: "policy-fund-v1", values: { old: "yes", "loan.has": "yes" }, rows: { loans: [{ who: "boss", lender: "가", gone: 1 }], old: [{ a: 1 }] } },
      NOW,
    );
    expect(okAnswers(f)).toEqual(
      policyAnswers({
        values: { "loan.has": "yes" },
        rows: { loans: [{ who: null, lender: "가", borrowedAt: null, left: null, source: null, agency: null }] },
      }),
    );
  });

  it("빈 줄은 저장할 때 버린다", () => {
    const f = addRow(setRowText(addRow(addRow(formOf(), LOANS), LOANS), LOANS, 1, "lender", "예시은행"), LOANS);
    expect(okAnswers(f).rows?.loans.map((r) => r.lender)).toEqual(["예시은행"]);
  });
});

describe("숫자 칸의 「모름」", () => {
  it("켜면 값은 unknown·숫자는 지움, 끄면 빈칸, 숫자를 적으면 모름이 풀린다", () => {
    let f = setIntText(formOf(), "credit.score", "750");
    f = toggleIntUnknown(f, "credit.score");
    expect(f.intText["credit.score"]).toBe("");
    expect(okAnswers(f).values["credit.score"]).toBe("unknown");
    expect(okAnswers(toggleIntUnknown(f, "credit.score")).values["credit.score"]).toBeNull();
    expect(okAnswers(setIntText(f, "credit.score", "620")).values["credit.score"]).toBe(620);
  });

  it("「모름」이 없는 숫자 칸에 온 unknown 은 빈칸으로 본다", () => {
    expect(okAnswers(formOf({ values: { "loan.cars": "unknown" } })).values["loan.cars"]).toBeNull();
  });
});

describe("정책자금 검사 글", () => {
  it("점수가 범위를 넘으면 그 칸에 쉬운 글을 붙인다", () => {
    expect(errorsOf(setIntText(formOf(), "credit.score", "1001"))).toEqual([{ field: "credit.score", message: "0에서 1000 사이 숫자로 적어 주세요." }]);
    expect(okAnswers(setIntText(formOf(), "credit.score", "1000")).values["credit.score"]).toBe(1000);
    expect(okAnswers(setIntText(formOf(), "credit.score", "0")).values["credit.score"]).toBe(0);
  });

  it.each([
    ["23-5", false],
    ["2023-13", false],
    ["2023-0", false],
    ["-5", false],
    ["1949-5", false],
    ["2027", false],
    ["2027-1", false],
    ["2023-5", "2023-05"],
    ["2026-12", "2026-12"],
    ["1950-1", "1950-01"],
    ["2024", "2024"],
  ])("빌린 때 %s", (text, expected) => {
    const f = setRowText(addRow(formOf(), LOANS), LOANS, 0, "borrowedAt", text);
    if (expected === false) expect(errorsOf(f)).toEqual([{ field: "loans.0.borrowedAt", message: "년은 네 자리, 월은 1~12로 적어 주세요." }]);
    else expect(okAnswers(f).rows?.loans[0].borrowedAt).toBe(expected);
  });

  it("아직 오지 않은 달은 따로 알린다", () => {
    const early = new Date("2026-11-30T01:00:00.000Z");
    const f = setRowText(addRow(formOf(), LOANS), LOANS, 0, "borrowedAt", "2026-12");
    expect(answersFromForm(POLICY, f, early)).toEqual({
      ok: false,
      fieldErrors: [{ field: "loans.0.borrowedAt", message: "이번 달까지만 적을 수 있습니다." }],
    });
  });

  it("한국 시간으로 달이 바뀌면 그 달을 받는다", () => {
    const newYear = new Date("2026-12-31T15:30:00.000Z");
    const f = setRowText(addRow(formOf(), LOANS), LOANS, 0, "borrowedAt", "2027-1");
    const r = answersFromForm(POLICY, f, newYear);
    expect(r.ok && r.answers.rows?.loans[0].borrowedAt).toBe("2027-01");
  });

  it("줄 번호는 빈 줄을 버리기 전 화면의 줄과 같다", () => {
    let f = addRow(addRow(formOf(), LOANS), LOANS);
    f = setRowText(f, LOANS, 1, "left", "12a");
    expect(errorsOf(f)).toEqual([{ field: "loans.1.left", message: "0에서 99999999 사이 숫자로 적어 주세요." }]);
    f = setRowText(f, LOANS, 1, "left", "");
    f = setRowText(f, LOANS, 1, "lender", "가".repeat(41));
    expect(errorsOf(f)).toEqual([{ field: "loans.1.lender", message: "40자 안으로 줄여 주세요." }]);
  });

  it("기업인증 숫자 칸의 글은 전과 같다", () => {
    const f = setIntText(formFromAnswers(CERT, null, NOW), "lab.people", "1000");
    expect(answersFromForm(CERT, f, NOW)).toEqual({ ok: false, fieldErrors: [{ field: "lab.people", message: "0~999 사이 숫자로 적어 주세요." }] });
  });
});

describe("오류를 칸에 붙이기", () => {
  it("줄 안의 칸·여러 줄 질문 이름은 칸 오류, rows·values·version 은 전체 글이다", () => {
    const map = fieldErrorMap(
      [
        { field: "loans.2.left", message: "가" },
        { field: "loans", message: "나" },
        { field: "rows", message: "다" },
        { field: "version", message: "라" },
        { field: "loans.2.none", message: "마" },
        { field: "others.0.left", message: "바" },
      ],
      POLICY,
    );
    expect(map).toEqual({ byField: { "loans.2.left": "가", loans: "나" }, general: "다 라 마 바" });
    expect(questionError(LOANS, map.byField)).toBe("나");
    expect(questionError(questionOf(POLICY, "score"), map.byField)).toBeUndefined();
  });
});

describe("빈 답", () => {
  it("칸과 줄이 모두 비어야 빈 답이다", () => {
    expect(isBlankAnswers(policyAnswers())).toBe(true);
    expect(isBlankAnswers(policyAnswers({ values: { "loan.cars": 0 } }))).toBe(false);
    expect(isBlankAnswers(policyAnswers({ rows: { loans: [LOAN] } }))).toBe(false);
  });
});

describe("사진·파일로 채우기(정책자금은 합치기)", () => {
  it("파일에서 읽은 질문만 바꾸고 나머지 답은 남긴다", () => {
    const before = formOf({ values: { "loan.has": "yes", "credit.score": 700, "arrears.localTax": "yes" }, rows: { loans: [LOAN] } });
    const after = mergeAnswersIntoForm(POLICY, before, policyAnswers({ values: { "credit.score": "unknown", "arrears.socialIns": "yes" } }), NOW);
    const out = okAnswers(after);
    expect(out.values["loan.has"]).toBe("yes");
    expect(out.values["credit.score"]).toBe("unknown");
    // 한 질문 안의 칸은 함께 바뀐다 — 파일에서 4대보험만 골랐으면 지방세는 빈칸
    expect(out.values["arrears.localTax"]).toBeNull();
    expect(out.values["arrears.socialIns"]).toBe("yes");
    expect(out.rows?.loans).toEqual([LOAN]);
  });

  it("파일에 줄이 있으면 줄을 통째로 바꾼다", () => {
    const next = { ...LOAN, lender: "다른은행" };
    const after = mergeAnswersIntoForm(POLICY, formOf({ rows: { loans: [LOAN, LOAN] } }), policyAnswers({ rows: { loans: [next] } }), NOW);
    expect(okAnswers(after).rows?.loans).toEqual([next]);
  });
});

describe("함께 쓰는 칸", () => {
  const at = "2026-12-16T14:05:00.000Z";

  it("질문지에 있는 칸만 덮는다", () => {
    const f = applySharedValues(POLICY, formOf({ values: { "loan.has": "no" } }), { values: { "arrears.socialIns": "yes", "arrears.localTax": null, other: "yes" }, at });
    const out = okAnswers(f).values;
    expect(out["arrears.socialIns"]).toBe("yes");
    expect(out["loan.has"]).toBe("no");
    expect("other" in out).toBe(false);
    expect(isOptionSelected(questionOf(POLICY, "tax").options![1], f)).toBe(true);
  });

  it("함께 쓰는 칸이 없으면 같은 폼이다", () => {
    const f = formOf();
    expect(applySharedValues(POLICY, f, null)).toBe(f);
  });
});

describe("임시 저장 되살리기", () => {
  it("줄·모름을 되살리고 정본에 없는 줄 칸은 버린다", () => {
    const f = toggleIntUnknown(setRowText(addRow(formOf(), LOANS), LOANS, 0, "borrowedAt", "2023-"), "credit.score");
    const raw = JSON.parse(JSON.stringify(f)) as ChecklistForm;
    raw.rows!.loans[0].gone = "x";
    raw.rows!.old = [{ a: "b" }];
    expect(sanitizeFormForSpec(POLICY, raw)).toEqual(f);
  });

  it("줄이 없는 옛 초안도 받는다", () => {
    const raw = JSON.parse(JSON.stringify(formOf())) as ChecklistForm;
    delete raw.rows;
    expect(sanitizeFormForSpec(POLICY, raw).rows).toEqual({ loans: [] });
  });

  it("기업인증 폼에는 rows 를 붙이지 않는다", () => {
    expect("rows" in sanitizeFormForSpec(CERT, formFromAnswers(CERT, null, NOW))).toBe(false);
  });
});

describe("선택지 — 정책자금 글자 값", () => {
  it("한 개 고르기는 다시 누르면 풀리고, 여러 개 고르기의 「없음」은 다른 답을 지운다", () => {
    const overdue = questionOf(POLICY, "overdue");
    let f = pickOne(formOf(), overdue, overdue.options![1]);
    expect(f.values["credit.overdue"]).toBe("past");
    f = pickOne(f, overdue, overdue.options![1]);
    expect(f.values["credit.overdue"]).toBeNull();
    const tax = questionOf(POLICY, "tax");
    f = toggleMany(toggleMany(f, tax, tax.options![0]), tax, tax.options![1]);
    expect([f.values["arrears.localTax"], f.values["arrears.socialIns"]]).toEqual(["yes", "yes"]);
    f = toggleMany(f, tax, tax.options![2]);
    expect([f.values["arrears.localTax"], f.values["arrears.socialIns"]]).toEqual(["no", "no"]);
    f = toggleMany(f, tax, tax.options![0]);
    expect([f.values["arrears.localTax"], f.values["arrears.socialIns"]]).toEqual(["yes", null]);
  });
});

describe("고정 바 글·파일 이름", () => {
  it("저장한 시각(한국)과 이름을 적고, 리포트가 있을 때만 상태를 덧붙인다", () => {
    expect(summaryLine(null)).toBe("입력하기");
    expect(summaryLine(policySaved())).toBe("12/16 23:05 김영업 저장");
    expect(summaryLine(policySaved({ savedAt: "2027-01-02T00:04:00.000Z", savedBy: " " }))).toBe("1/2 09:04 이름 없음 저장");
    expect(summaryLine(policySaved({ savedAt: "모름" }))).toBe("김영업 저장");
    expect(summaryLine(certSaved())).toBe("12/16 23:05 김영업 저장 · 리포트 첨부됨");
  });

  it("종류마다 파일 이름 머리가 다르다", () => {
    expect(buildChecklistPdfFilename("예시/상사", NOW)).toBe("기업인증 질문 리스트_예시상사_20261217.pdf");
    expect(buildChecklistPdfFilename("예시상사", NOW, "정책자금 체크리스트")).toBe("정책자금 체크리스트_예시상사_20261217.pdf");
    expect(buildChecklistPdfFilename(undefined, NOW, "정책자금 체크리스트")).toBe("정책자금 체크리스트_20261217.pdf");
  });
});
