// 정책자금 질문지 3판 — 이어지는 질문(when)이 열고 닫히는 길, 숨은 줄·칸의 저장, 사진·파일 합치기, 질문지 모양.
// 앞 질문 답과 이어지는 여러 개 고르기의 맞춤·저장 규칙은 follow-lead.test.ts, 질문지 확인(guards)은 guards.test.ts 에 있다.
import { describe, expect, it } from "vitest";
import {
  answersFromForm,
  fieldErrorMap,
  formFromAnswers,
  mergeAnswersIntoForm,
  pickOne,
  questionError,
  sanitizeFormForSpec,
  type ChecklistForm,
} from "../form-state";
import { afterAnswer } from "../follow";
import { addRow, dropBlankRows, isQuestionShown, pickRowOption, removeRow, setRowText } from "../rows";
import type { ChecklistAnswers } from "../types";
import { LOAN_V1, NOW, POLICY_V1, policyAnswersV1, questionOf } from "./specs";

const HAS = questionOf(POLICY_V1, "hasLoan");
const LOANS = questionOf(POLICY_V1, "loans");
const OVERDUE = questionOf(POLICY_V1, "overdue");
const KIND = questionOf(POLICY_V1, "arrearsKind");
const [YES, NO] = HAS.options!;
const BLANK_ROW = { place: "", borrowed: "", left: "", borrowedAt: "" };
const FILLED_ROW = { place: "bank", borrowed: null, left: 3000, borrowedAt: null };

const blankForm = () => formFromAnswers(POLICY_V1, null, NOW);

/** 「예」를 누른 폼 — 화면과 같은 길(pickOne 뒤 afterAnswer)로 만든다. */
const pressYes = (f: ChecklistForm) => afterAnswer(POLICY_V1, pickOne(f, HAS, YES), HAS);
const pressNo = (f: ChecklistForm) => afterAnswer(POLICY_V1, pickOne(f, HAS, NO), HAS);

function okAnswers(f: ChecklistForm): ChecklistAnswers {
  const r = answersFromForm(POLICY_V1, f, NOW);
  if (!r.ok) throw new Error(JSON.stringify(r.fieldErrors));
  return r.answers;
}

describe("이어지는 질문 — 줄 열기", () => {
  it("처음에는 줄이 없고, 「예」를 누르면 빈 줄이 정확히 하나 생긴다", () => {
    const f0 = blankForm();
    expect(f0.rows?.loans).toEqual([]);
    expect(isQuestionShown(LOANS, f0)).toBe(false);
    const f1 = pressYes(f0);
    expect(isQuestionShown(LOANS, f1)).toBe(true);
    expect(f1.rows?.loans).toEqual([BLANK_ROW]);
  });

  it("줄이 이미 있으면 「예」를 다시 눌러도 줄을 더하지 않는다", () => {
    const typed = setRowText(pressYes(blankForm()), LOANS, 0, "borrowedAt", "2024");
    // 「예」를 껐다(답 없음) 다시 켜도 줄은 하나 그대로다
    const off = pickOne(typed, HAS, YES);
    expect(off.values["loan.has"]).toBeNull();
    const back = pressYes(off);
    expect(back.values["loan.has"]).toBe("yes");
    expect(back.rows?.loans).toHaveLength(1);
    expect(back.rows?.loans[0].borrowedAt).toBe("2024");
  });

  it("「아니오」를 누르면 줄을 열지 않는다", () => {
    expect(pressNo(blankForm()).rows?.loans).toEqual([]);
  });

  it("「예」를 눌러 끄면(아무 답도 아님) 줄을 열지 않는다", () => {
    const f = afterAnswer(POLICY_V1, pickOne(pickOne(blankForm(), HAS, YES), HAS, YES), HAS);
    expect(f.values["loan.has"]).toBeNull();
    expect(f.rows?.loans).toEqual([]);
  });

  it("다른 질문의 답을 고르는 일은 줄을 건드리지 않는다", () => {
    const f = afterAnswer(POLICY_V1, pickOne(blankForm(), OVERDUE, OVERDUE.options![0]), OVERDUE);
    expect(f.rows?.loans).toEqual([]);
  });

  it("앞 질문 답이 바뀌지 않았다면 afterAnswer 는 같은 폼을 돌려준다", () => {
    const f = blankForm();
    expect(afterAnswer(POLICY_V1, f, OVERDUE)).toBe(f);
  });
});

describe("이어지는 질문 — 숨은 줄은 화면에만 남고 답에는 없다", () => {
  const filled = () => setRowText(pickRowOption(pressYes(blankForm()), LOANS, 0, "place", "bank"), LOANS, 0, "left", "3000");

  it("「예」일 때는 줄이 답에 실린다", () => {
    expect(okAnswers(filled()).rows?.loans).toEqual([FILLED_ROW]);
  });

  it("「아니오」로 바꾸면 줄은 폼에 남지만 답에는 빈 목록이다", () => {
    const f = pressNo(filled());
    expect(f.rows?.loans).toHaveLength(1);
    expect(isQuestionShown(LOANS, f)).toBe(false);
    const out = okAnswers(f);
    expect(out.rows).toEqual({ loans: [] });
    expect(out.values["loan.has"]).toBe("no");
  });

  it("아직 답하지 않은 상태(null)에서도 줄은 답에 실리지 않는다", () => {
    const f = { ...filled(), values: { ...filled().values, "loan.has": null } };
    expect(okAnswers(f).rows).toEqual({ loans: [] });
  });

  it("「예」를 다시 누르면 숨었던 줄이 그대로 되살아난다", () => {
    const back = pressYes(pressNo(filled()));
    expect(back.rows?.loans).toHaveLength(1);
    expect(okAnswers(back).rows?.loans).toEqual([FILLED_ROW]);
  });

  it("숨은 줄의 칸 오류는 저장을 막지 않고, 보이면 오류가 난다", () => {
    const bad = setRowText(filled(), LOANS, 0, "borrowedAt", "23-5");
    const r = answersFromForm(POLICY_V1, bad, NOW);
    expect(r.ok ? [] : r.fieldErrors.map((e) => e.field)).toEqual(["loans.0.borrowedAt"]);
    const hidden = pressNo(bad);
    expect(answersFromForm(POLICY_V1, hidden, NOW).ok).toBe(true);
    // 숨은 줄에 범위를 넘는 숫자 오류가 있어도 같다
    const bigLeft = setRowText(hidden, LOANS, 0, "left", "999999999");
    expect(answersFromForm(POLICY_V1, bigLeft, NOW).ok).toBe(true);
  });

  it("줄 목록 전체에 걸린 오류(loans)는 그 질문에 붙는다", () => {
    const map = fieldErrorMap([{ field: "loans", message: "대출 줄이 너무 많습니다." }], POLICY_V1);
    expect(questionError(LOANS, map.byField)).toBe("대출 줄이 너무 많습니다.");
    expect(map.general).toBe("");
  });

  it("빈 줄 버리기는 숨은 줄에도 같은 규칙이다 — 글자가 있는 숨은 줄은 지우지 않는다", () => {
    const hidden = pressNo(filled());
    expect(dropBlankRows(POLICY_V1, hidden)).toBe(hidden);
    const withBlank = addRow(hidden, LOANS);
    expect(dropBlankRows(POLICY_V1, withBlank).rows?.loans).toHaveLength(1);
  });

  it("줄을 모두 지운 뒤 「예」를 다시 누르면 빈 줄 하나가 다시 열린다", () => {
    const f = removeRow(pressYes(blankForm()), LOANS, 0);
    expect(f.rows?.loans).toEqual([]);
    expect(pressYes(pickOne(f, HAS, NO)).rows?.loans).toHaveLength(1);
  });
});

describe("이어지는 여러 개 고르기 — 보이고 숨는 때", () => {
  it("밀린 세금이 「예」일 때만 보이고, 비어 있거나 「아니오」면 숨는다", () => {
    const ARREARS = questionOf(POLICY_V1, "arrears");
    expect(isQuestionShown(KIND, blankForm())).toBe(false);
    const yes = afterAnswer(POLICY_V1, pickOne(blankForm(), ARREARS, ARREARS.options![0]), ARREARS);
    expect(isQuestionShown(KIND, yes)).toBe(true);
    const no = afterAnswer(POLICY_V1, pickOne(blankForm(), ARREARS, ARREARS.options![1]), ARREARS);
    expect(isQuestionShown(KIND, no)).toBe(false);
  });
});

describe("저장한 뒤에는 고친 것이 없는 상태와 모순이 없다", () => {
  const savedForm = () => pressNo(pickRowOption(pressYes(blankForm()), LOANS, 0, "place", "bank"));

  it("「예」→「아니오」로 저장한 답을 폼으로 되돌려 다시 꺼내면 같은 답이다", () => {
    const saved = okAnswers(savedForm());
    expect(saved.rows).toEqual({ loans: [] });
    expect(okAnswers(formFromAnswers(POLICY_V1, saved, NOW))).toEqual(saved);
    // 숨은 줄이 남은 지금 폼과 저장본에서 만든 폼이 같은 답을 낸다 — 화면이 「저장 안 한 내용」으로 남을 까닭이 없다
    expect(okAnswers(savedForm())).toEqual(okAnswers(formFromAnswers(POLICY_V1, saved, NOW)));
  });

  it("저장본으로 되돌리면 숨은 줄이 없는 폼이 되고, 「예」를 누르면 빈 줄 하나가 열린다", () => {
    const reverted = formFromAnswers(POLICY_V1, okAnswers(savedForm()), NOW);
    expect(reverted.rows?.loans).toEqual([]);
    expect(pressYes(reverted).rows?.loans).toHaveLength(1);
  });

  it("임시 저장(JSON)을 거쳐도 숨은 줄·답이 달라지지 않는다", () => {
    const f = savedForm();
    const raw = JSON.parse(JSON.stringify(f)) as ChecklistForm;
    const restored = sanitizeFormForSpec(POLICY_V1, raw);
    expect(restored).toEqual(f);
    expect(okAnswers(restored)).toEqual(okAnswers(f));
  });

  it("「예」로 저장한 답은 줄이 그대로 되살아난다(빈 줄은 저장하지 않으므로 줄 수는 글자 있는 줄만)", () => {
    const f = pickRowOption(addRow(pressYes(blankForm()), LOANS), LOANS, 1, "place", "policy");
    const saved = okAnswers(f);
    expect(saved.rows?.loans).toHaveLength(1);
    const back = formFromAnswers(POLICY_V1, saved, NOW);
    expect(isQuestionShown(LOANS, back)).toBe(true);
    expect(back.rows?.loans).toHaveLength(1);
    expect(okAnswers(back)).toEqual(saved);
  });
});

describe("사진·파일로 채우기(합치기)", () => {
  it("파일에 줄이 있고 「예」도 함께 오면 합친 뒤 줄이 보이고 답에도 실린다", () => {
    const file = policyAnswersV1({ values: { "loan.has": "yes" }, rows: { loans: [LOAN_V1, { ...LOAN_V1, place: "policy" }] } });
    const after = mergeAnswersIntoForm(POLICY_V1, blankForm(), file, NOW);
    expect(isQuestionShown(LOANS, after)).toBe(true);
    expect(after.rows?.loans).toHaveLength(2);
    expect(okAnswers(after).rows?.loans).toEqual(file.rows!.loans);
  });

  it("지금 「아니오」인 폼에 「예」와 줄이 든 파일을 합치면 「예」로 바뀌어 줄이 보인다", () => {
    const before = pressNo(blankForm());
    const file = policyAnswersV1({ values: { "loan.has": "yes" }, rows: { loans: [LOAN_V1] } });
    const after = mergeAnswersIntoForm(POLICY_V1, before, file, NOW);
    expect(after.values["loan.has"]).toBe("yes");
    expect(okAnswers(after).rows?.loans).toEqual([LOAN_V1]);
  });

  it("파일이 「아니오」만 주면 숨은 줄은 남기되 답에서는 빠진다", () => {
    const before = pressYes(pickRowOption(pressYes(blankForm()), LOANS, 0, "place", "bank"));
    const after = mergeAnswersIntoForm(POLICY_V1, before, policyAnswersV1({ values: { "loan.has": "no" } }), NOW);
    expect(after.values["loan.has"]).toBe("no");
    expect(okAnswers(after).rows).toEqual({ loans: [] });
  });
});

describe("오류 칸 붙이기", () => {
  it("줄 안의 칸 오류는 이어지는 질문(loans)에 붙는다", () => {
    const f = setRowText(pressYes(blankForm()), LOANS, 0, "borrowedAt", "23-5");
    const r = answersFromForm(POLICY_V1, f, NOW);
    expect(r.ok).toBe(false);
    const map = fieldErrorMap(r.ok ? [] : r.fieldErrors, POLICY_V1);
    expect(map.byField["loans.0.borrowedAt"]).toBe("년은 네 자리, 월은 1~12로 적어 주세요.");
    expect(map.general).toBe("");
  });
});

describe("질문지 모양 — 예·아니오와 값만 받는다", () => {
  it("질문지에 들어 있는 질문과 칸 이름, 묶음 제목이 3판과 같다", () => {
    expect(POLICY_V1.groups[0].title).toBe("");
    expect(POLICY_V1.cells.map((c) => c.id)).toEqual([
      "loan.has",
      "credit.overdue",
      "credit.score",
      "arrears.has",
      "arrears.nationalTax",
      "arrears.localTax",
      "arrears.socialIns",
    ]);
    expect(LOANS.when).toEqual({ cell: "loan.has", value: "yes" });
    expect(KIND.when).toEqual({ cell: "arrears.has", value: "yes" });
    expect(KIND.keepOthers).toBe(true);
    expect(KIND.alsoAccept).toEqual(["unknown"]);
  });

  it("질문 번호는 이어지는 질문이 따로 세지 않아 1·1·2·3·4·4 이다", () => {
    expect(POLICY_V1.groups.flatMap((g) => g.questions).map((q) => [q.id, q.no])).toEqual([
      ["hasLoan", 1],
      ["loans", 1],
      ["overdue", 2],
      ["score", 3],
      ["arrears", 4],
      ["arrearsKind", 4],
    ]);
  });

  it("「모름」 선택지·「모름」 단추 글·옛 칸 이름이 질문지에 없다", () => {
    const text = JSON.stringify(POLICY_V1);
    for (const old of ["lender", "agency", "loan.cars", "overdueNow", "overduePast", "guaranteeTrouble", "\"source\"", "\"hint\"", "\"memo\"", "모름"]) {
      expect(text).not.toContain(old);
    }
    const labels = POLICY_V1.groups.flatMap((g) => g.questions).flatMap((q) => (q.type === "one" ? (q.options ?? []).map((o) => o.label) : []));
    expect(labels).toEqual(["예", "아니오", "예", "아니오", "예", "아니오"]);
  });
});
