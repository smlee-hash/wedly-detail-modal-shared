// 정책자금 2판(대표님 PDF 12/17, 노션 NO.1003) — 머리 칸 넷·밑줄 글 칸·「모름」 숫자 칸·처음부터 펼친 빈 줄의 폼 ↔ 답.
import { describe, expect, it } from "vitest";
import {
  answersFromForm,
  formFromAnswers,
  mergeAnswersIntoForm,
  sanitizeFormForSpec,
  setIntText,
  setTextValue,
  toggleIntUnknown,
  type ChecklistForm,
} from "../form-state";
import { addRow, dropBlankRows, parseFreeText, removeRow, screenRowErrors, setRowText, type RowsQuestion } from "../rows";
import type { ChecklistAnswers } from "../types";
import { LOAN, NOW, POLICY, POLICY_V1, policyAnswers, questionOf } from "./specs";

const LOANS = questionOf(POLICY, "loans") as RowsQuestion;
const SCORE = questionOf(POLICY, "score");
const blank = () => formFromAnswers(POLICY, null, NOW);
const saved = (over: Partial<ChecklistAnswers> = {}) => formFromAnswers(POLICY, policyAnswers(over), NOW);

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

describe("빈 창과 저장한 답", () => {
  it("아직 답이 없으면 빌린 돈 빈 줄 하나를 펼치고 머리 칸·확인 날짜는 비어 있다", () => {
    const f = blank();
    expect(f.rows?.loans).toEqual([{ who: "", lender: "", borrowedAt: "" }]);
    expect([f.checkedAt, f.staff, f.contactName, f.position, f.phone]).toEqual(["", "", "", "", ""]);
  });

  it("저장한 답에 줄이 없으면 줄 없이 「추가」 단추만 둔다(승인 시안과 같다)", () => {
    expect(saved().rows?.loans).toEqual([]);
  });

  it("빈 창을 그대로 저장하면 머리 칸은 null, 빈 줄은 버리고 확인 날짜 열쇠는 없다", () => {
    const answers = okAnswers(blank());
    expect(answers).toEqual(policyAnswers({ staff: null, contactName: null, position: null, phone: null }));
    expect(answers).not.toHaveProperty("checkedAt");
  });

  it("저장한 답(머리 칸·글 칸·「모름」·줄)을 폼에 넣었다 다시 꺼내면 같다", () => {
    const answers = policyAnswers({
      staff: "김사무",
      contactName: "홍길동",
      position: "대표",
      phone: "010-1234-5678",
      values: { "loan.has": "yes", "loan.left": "3,000만원", "credit.score": "unknown", "loan.fromGov": "yes" },
      rows: { loans: [LOAN, { who: "회사", lender: "○○은행", borrowedAt: null }] },
    });
    const back = okAnswers(formFromAnswers(POLICY, answers, NOW));
    expect(back).toEqual({ ...answers, rows: { loans: [LOAN, { who: "회사", lender: "○○은행", borrowedAt: null }] } });
  });
});

describe("머리 칸", () => {
  it("리포트 앱 검사처럼 다듬고(NFKC·숨은 글자·빈칸 줄이기) 40자를 넘으면 그 칸 오류", () => {
    const f = { ...blank(), staff: "  김​사무  ", contactName: "홍　길동", phone: "０１０-1234" };
    expect(okAnswers(f)).toMatchObject({ staff: "김사무", contactName: "홍 길동", phone: "010-1234" });
    expect(errorsOf({ ...blank(), position: "가".repeat(41) })).toEqual([{ field: "position", message: "직책은 40자 이내로 적어 주세요." }]);
  });

  it("40자는 글자 수로 센다 — 그림 글자 40개는 받는다", () => {
    expect(okAnswers({ ...blank(), staff: "😀".repeat(40) }).staff).toBe("😀".repeat(40));
  });
});

describe("밑줄 글 칸(text)", () => {
  it("parseFreeText — 다듬은 뒤 비면 null, 40자를 넘으면 오류", () => {
    expect(parseFreeText("  3,000\t만원 ")).toEqual({ value: "3,000 만원" });
    expect(parseFreeText("​ ⁠")).toEqual({ value: null });
    expect(parseFreeText("ＡＢ")).toEqual({ value: "AB" });
    expect(parseFreeText("가".repeat(40))).toEqual({ value: "가".repeat(40) });
    expect(parseFreeText("가".repeat(41))).toEqual({ value: null, error: "40자까지만 적어 주세요." });
  });

  it("질문 글 칸은 적은 그대로 두었다가 저장 때 다듬고, 너무 길면 그 칸 오류", () => {
    const f = setTextValue(blank(), "loan.left", "  3,000만원 ");
    expect(f.values["loan.left"]).toBe("  3,000만원 ");
    expect(okAnswers(f).values["loan.left"]).toBe("3,000만원");
    expect(setTextValue(f, "loan.left", "").values["loan.left"]).toBeNull();
    expect(errorsOf(setTextValue(blank(), "loan.left", "가".repeat(41)))).toEqual([{ field: "loan.left", message: "40자까지만 적어 주세요." }]);
  });

  it("줄 안 글 칸이 너무 길면 그 줄·칸 오류(줄 번호는 0부터)", () => {
    const f = setRowText(blank(), LOANS, 0, "lender", "가".repeat(41));
    expect(errorsOf(f)).toEqual([{ field: "loans.0.lender", message: "40자까지만 적어 주세요." }]);
  });

  it("저장된 글이 아닌 값(숫자 등)은 빈칸으로 본다", () => {
    expect(saved({ values: { "loan.left": 3000 } }).values["loan.left"]).toBeNull();
  });
});

describe("신용점수 「모름」", () => {
  it("켜면 숫자 글을 비우고 unknown, 다시 누르면 빈 값", () => {
    const typed = setIntText(blank(), "credit.score", "1500");
    const on = toggleIntUnknown(typed, SCORE);
    expect(on.values["credit.score"]).toBe("unknown");
    expect(on.intText["credit.score"]).toBe("");
    expect(okAnswers(on).values["credit.score"]).toBe("unknown");
    expect(toggleIntUnknown(on, SCORE).values["credit.score"]).toBeNull();
  });

  it("「모름」을 켠 뒤 숫자를 적으면 「모름」이 꺼진다", () => {
    const f = setIntText(toggleIntUnknown(blank(), SCORE), "credit.score", "820");
    expect(f.values["credit.score"]).toBeNull();
    expect(okAnswers(f).values["credit.score"]).toBe(820);
  });

  it("0~1000 밖이면 그 칸 오류", () => {
    expect(errorsOf(setIntText(blank(), "credit.score", "1001"))).toEqual([{ field: "credit.score", message: "0에서 1000 사이 숫자로 적어 주세요." }]);
  });

  it("「모름」 글이 없는 숫자 질문은 켜지지 않는다", () => {
    const q = { ...SCORE, unknown: undefined };
    const f = blank();
    expect(toggleIntUnknown(f, q)).toBe(f);
  });
});

describe("빌린 돈 줄", () => {
  it("하나뿐인 줄을 지우면 빈 줄 하나를 다시 펼치고, 빈 줄을 미리 펼치지 않는 질문은 비운다", () => {
    const f = setRowText(blank(), LOANS, 0, "who", "대표님");
    expect(removeRow(f, LOANS, 0).rows?.loans).toEqual([{ who: "", lender: "", borrowedAt: "" }]);
    const v1Loans = questionOf(POLICY_V1, "loans");
    const v1 = addRow(formFromAnswers(POLICY_V1, null, NOW), v1Loans);
    expect(removeRow(v1, v1Loans, v1.rows!.loans.length - 1).rows?.loans).toHaveLength(v1.rows!.loans.length - 1);
  });

  it("저장해도 화면의 빈 줄은 그대로 둔다(승인 시안 2판) — 서버 오류 줄 번호는 화면에서 몇 번째로 적은 줄인지로 바꾼다", () => {
    const f = blank();
    expect(dropBlankRows(POLICY, f)).toBe(f);
    const filledThenBlank = addRow(setRowText(f, LOANS, 0, "who", "대표님"), LOANS);
    expect(dropBlankRows(POLICY, filledThenBlank)).toBe(filledThenBlank);
    const blankFirst = setRowText(addRow(addRow(f, LOANS), LOANS), LOANS, 2, "who", "회사");
    expect(dropBlankRows(POLICY, blankFirst)).toBe(blankFirst);
    const err = (field: string) => [{ field, message: "가짜 오류" }];
    expect(screenRowErrors(POLICY, blankFirst, err("loans.0.who"))).toEqual(err("loans.2.who"));
    expect(screenRowErrors(POLICY, blankFirst, err("loans.5.who"))).toEqual(err("loans.5.who"));
    expect(screenRowErrors(POLICY, blankFirst, err("credit.score"))).toEqual(err("credit.score"));
    expect(screenRowErrors(POLICY, blankFirst, undefined)).toBeUndefined();
  });

  it("저장하면 빈 줄을 버린 줄만 싣는다", () => {
    const f = addRow(setRowText(blank(), LOANS, 0, "lender", " 신용보증재단 "), LOANS);
    expect(okAnswers(f).rows).toEqual({ loans: [{ who: null, lender: "신용보증재단", borrowedAt: null }] });
  });
});

describe("사진·파일로 채우기(합치기)", () => {
  it("파일에 적힌 머리 칸·글 칸·줄만 바꾸고 나머지는 남긴다", () => {
    const form = { ...setTextValue(blank(), "loan.left", "1,000만원"), staff: "김사무", contactName: "홍길동" };
    const file = policyAnswers({ staff: "", contactName: "이영희", values: { "credit.score": "unknown" }, rows: { loans: [LOAN] } });
    const merged = mergeAnswersIntoForm(POLICY, form, file, NOW);
    expect(merged.staff).toBe("김사무");
    expect(merged.contactName).toBe("이영희");
    expect(merged.values["loan.left"]).toBe("1,000만원");
    expect(merged.values["credit.score"]).toBe("unknown");
    expect(merged.rows?.loans).toEqual([LOAN]);
  });
});

describe("임시 저장 복원", () => {
  it("글 칸·「모름」·머리 칸을 그대로 되살린다", () => {
    const f = { ...toggleIntUnknown(setTextValue(blank(), "loan.left", "3,000만원"), SCORE), position: "대표" };
    const back = sanitizeFormForSpec(POLICY, JSON.parse(JSON.stringify(f)) as ChecklistForm);
    expect(back.values["loan.left"]).toBe("3,000만원");
    expect(back.values["credit.score"]).toBe("unknown");
    expect(back.position).toBe("대표");
    expect(back.rows?.loans).toEqual(f.rows?.loans);
  });
});
