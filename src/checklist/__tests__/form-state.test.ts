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
  toggleMany,
  type ChecklistForm,
} from "../form-state";
import { addRow, pickRowOption, setRowText } from "../rows";
import type { ChecklistAnswers } from "../types";
import { CERT, LOAN, NOW, POLICY, certSaved, policyAnswers, policySaved, questionOf } from "./specs";

const LOANS = questionOf(POLICY, "loans");
const formOf = (over: Partial<ChecklistAnswers> = {}) => formFromAnswers(POLICY, policyAnswers(over), NOW);
/** 「지금 갚고 있는 대출이 있나요?」에 「있음」이라고 답한 폼 — 줄이 화면에 보이고 저장에 실린다. */
const withLoans = (over: Partial<ChecklistAnswers> = {}) => formOf({ ...over, values: { "loan.has": "yes", ...(over.values ?? {}) } });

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
        "credit.overdue": "no",
        "credit.score": 750,
        "arrears.has": "yes",
        "arrears.nationalTax": "yes",
        "arrears.localTax": null,
        "arrears.socialIns": "yes",
      },
      rows: {
        loans: [
          LOAN,
          { place: "policy", borrowed: 100, left: 0, borrowedAt: "2024" },
          { place: null, borrowed: 0, left: 0, borrowedAt: null },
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
      {
        version: "policy-fund-v1",
        values: { old: "yes", "loan.has": "yes", "credit.overdue": "unknown", "credit.score": "unknown" },
        rows: { loans: [{ who: "boss", place: "bank", gone: 1 }], old: [{ a: 1 }] },
      },
      NOW,
    );
    expect(okAnswers(f)).toEqual(
      policyAnswers({
        values: { "loan.has": "yes" },
        rows: { loans: [{ place: "bank", borrowed: null, left: null, borrowedAt: null }] },
      }),
    );
  });

  it("빈 줄은 저장할 때 버린다", () => {
    const f = addRow(pickRowOption(addRow(addRow(withLoans(), LOANS), LOANS), LOANS, 1, "place", "bank"), LOANS);
    expect(okAnswers(f).rows?.loans.map((r) => r.place)).toEqual(["bank"]);
  });
});

describe("숫자 칸", () => {
  it("숫자를 적으면 값이 되고 지우면 빈칸이다 — 「모름」 단추는 없다", () => {
    const f = setIntText(formOf(), "credit.score", "750");
    expect(okAnswers(f).values["credit.score"]).toBe(750);
    expect(okAnswers(setIntText(f, "credit.score", "")).values["credit.score"]).toBeNull();
  });

  it("예전에 저장된 unknown 은 숫자 칸에서도 줄 안 숫자 칸에서도 빈칸으로 본다", () => {
    const f = formOf({ values: { "credit.score": "unknown", "loan.has": "yes" }, rows: { loans: [{ place: "bank", borrowed: "unknown", left: 10, borrowedAt: null }] } });
    expect(f.intText["credit.score"]).toBe("");
    expect(f.rows?.loans[0].borrowed).toBe("");
    const out = okAnswers(f);
    expect(out.values["credit.score"]).toBeNull();
    expect(out.rows?.loans).toEqual([{ place: "bank", borrowed: null, left: 10, borrowedAt: null }]);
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
    const f = setRowText(addRow(withLoans(), LOANS), LOANS, 0, "borrowedAt", text);
    if (expected === false) expect(errorsOf(f)).toEqual([{ field: "loans.0.borrowedAt", message: "년은 네 자리, 월은 1~12로 적어 주세요." }]);
    else expect(okAnswers(f).rows?.loans[0].borrowedAt).toBe(expected);
  });

  it("아직 오지 않은 달은 따로 알린다", () => {
    const early = new Date("2026-11-30T01:00:00.000Z");
    const f = setRowText(addRow(withLoans(), LOANS), LOANS, 0, "borrowedAt", "2026-12");
    expect(answersFromForm(POLICY, f, early)).toEqual({
      ok: false,
      fieldErrors: [{ field: "loans.0.borrowedAt", message: "이번 달까지만 적을 수 있습니다." }],
    });
  });

  it("한국 시간으로 달이 바뀌면 그 달을 받는다", () => {
    const newYear = new Date("2026-12-31T15:30:00.000Z");
    const f = setRowText(addRow(withLoans(), LOANS), LOANS, 0, "borrowedAt", "2027-1");
    const r = answersFromForm(POLICY, f, newYear);
    expect(r.ok && r.answers.rows?.loans[0].borrowedAt).toBe("2027-01");
  });

  it("줄 번호는 빈 줄을 버리기 전 화면의 줄과 같다", () => {
    let f = addRow(addRow(withLoans(), LOANS), LOANS);
    f = setRowText(f, LOANS, 1, "left", "12a");
    expect(errorsOf(f)).toEqual([{ field: "loans.1.left", message: "0에서 99999999 사이 숫자로 적어 주세요." }]);
    f = setRowText(f, LOANS, 1, "left", "");
    f = setRowText(f, LOANS, 1, "borrowed", "100000000");
    expect(errorsOf(f)).toEqual([{ field: "loans.1.borrowed", message: "0에서 99999999 사이 숫자로 적어 주세요." }]);
  });

  it("대출이 없다고 답하면 숨은 줄의 틀린 칸은 오류가 아니고 줄도 저장되지 않는다", () => {
    const f = setRowText(addRow(formOf({ values: { "loan.has": "no" } }), LOANS), LOANS, 0, "left", "12a");
    expect(f.rows?.loans).toHaveLength(1);
    const out = okAnswers(f);
    expect(out.rows).toEqual({ loans: [] });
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
    expect(isBlankAnswers(policyAnswers({ values: { "credit.score": 0 } }))).toBe(false);
    expect(isBlankAnswers(policyAnswers({ rows: { loans: [LOAN] } }))).toBe(false);
  });
});

describe("사진·파일로 채우기(정책자금은 합치기)", () => {
  it("파일에서 읽은 질문만 바꾸고 나머지 답은 남긴다", () => {
    const before = withLoans({ values: { "credit.score": 700, "arrears.has": "yes", "arrears.localTax": "yes" }, rows: { loans: [LOAN] } });
    const after = mergeAnswersIntoForm(POLICY, before, policyAnswers({ values: { "credit.score": 520, "arrears.socialIns": "yes" } }), NOW);
    const out = okAnswers(after);
    expect(out.values["loan.has"]).toBe("yes");
    expect(out.values["credit.score"]).toBe(520);
    // 한 질문 안의 칸은 함께 바뀐다 — 파일에서 4대보험만 골랐으면 지방세는 빈칸. 파일이 안 준 앞 질문 답(예)은 남는다.
    expect(out.values["arrears.has"]).toBe("yes");
    expect(out.values["arrears.localTax"]).toBeNull();
    expect(out.values["arrears.socialIns"]).toBe("yes");
    expect(out.rows?.loans).toEqual([LOAN]);
  });

  it.each(["no", "unknown"])("기업인증에 적어 둔 답(%s)은 파일에서 국세만 읽었을 때 지우지 않는다", (kept) => {
    const before = formOf({ values: { "arrears.localTax": kept, "arrears.socialIns": kept } });
    const out = okAnswers(mergeAnswersIntoForm(POLICY, before, policyAnswers({ values: { "arrears.has": "yes", "arrears.nationalTax": "yes" } }), NOW)).values;
    expect([out["arrears.has"], out["arrears.nationalTax"], out["arrears.localTax"], out["arrears.socialIns"]]).toEqual(["yes", "yes", kept, kept]);
  });

  it("한 칸은 「예」·한 칸은 「없음」이면 파일에 없는 「예」만 비우고, 파일에서 고른 칸은 「없음」 위에도 적는다", () => {
    const before = formOf({ values: { "arrears.has": "yes", "arrears.localTax": "yes", "arrears.socialIns": "no" } });
    const kinds = (values: Record<string, string>) => {
      const out = okAnswers(mergeAnswersIntoForm(POLICY, before, policyAnswers({ values }), NOW)).values;
      return [out["arrears.nationalTax"], out["arrears.localTax"], out["arrears.socialIns"]];
    };
    expect(kinds({ "arrears.has": "yes", "arrears.nationalTax": "yes" })).toEqual(["yes", null, "no"]);
    expect(kinds({ "arrears.has": "yes", "arrears.socialIns": "yes" })).toEqual([null, null, "yes"]);
  });

  it("파일에 줄이 있으면 줄을 통째로 바꾼다", () => {
    const next = { ...LOAN, place: "policy" };
    const after = mergeAnswersIntoForm(POLICY, withLoans({ rows: { loans: [LOAN, LOAN] } }), policyAnswers({ values: { "loan.has": "yes" }, rows: { loans: [next] } }), NOW);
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
    // 4대보험료가 「예」로 오면 앞 질문(밀린 세금이 있나요?)도 「예」로 맞춘다
    expect(out["arrears.has"]).toBe("yes");
    expect(isOptionSelected(questionOf(POLICY, "arrearsKind").options![2], f)).toBe(true);
  });

  it("함께 쓰는 칸이 없으면 같은 폼이다", () => {
    const f = formOf();
    expect(applySharedValues(POLICY, f, null)).toBe(f);
  });
});

describe("임시 저장 되살리기", () => {
  it("줄·숫자를 되살리고 정본에 없는 줄 칸은 버린다", () => {
    const f = setIntText(setRowText(addRow(withLoans(), LOANS), LOANS, 0, "borrowedAt", "2023-"), "credit.score", "700");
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

describe("선택지 — 예·아니오", () => {
  it("한 개 고르기는 다른 걸 누르면 바뀌고, 같은 걸 다시 누르면 풀린다", () => {
    const hasLoan = questionOf(POLICY, "hasLoan");
    let f = pickOne(formOf(), hasLoan, hasLoan.options![0]);
    expect(f.values["loan.has"]).toBe("yes");
    f = pickOne(f, hasLoan, hasLoan.options![1]);
    expect(f.values["loan.has"]).toBe("no");
    f = pickOne(f, hasLoan, hasLoan.options![1]);
    expect(f.values["loan.has"]).toBeNull();
  });

  it("기업인증의 「없음」(단독 선택지)은 켜면 칸 전부를 그 값으로 하고, 다시 누르면 그 칸만 비운다", () => {
    const tax = questionOf(CERT, "tax");
    let f = toggleMany(formFromAnswers(CERT, null, NOW), tax, tax.options![2]);
    expect([f.values["arrears.localTax"], f.values["arrears.socialIns"]]).toEqual(["no", "no"]);
    f = toggleMany(f, tax, tax.options![2]);
    expect([f.values["arrears.localTax"], f.values["arrears.socialIns"]]).toEqual([null, null]);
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
