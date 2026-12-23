// @vitest-environment jsdom
// 대표님이 그린 5문항 양식(2026-12-23) — 대출 줄 위의 파란 안내 글과 신용점수 제목의 회색 꼬리가 창에도 보여야 한다.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChecklistQuestionBlock } from "../ChecklistQuestionBody";
import type { QuestionCtx } from "../ChecklistRows";
import { formFromAnswers } from "../form-state";
import { isChecklistSpec } from "../guards";
import { panelStyles } from "../panel-styles";
import type { ChecklistQuestion, ChecklistSpec } from "../types";
import { CERT, NOW, questionOf } from "./specs";

const GUIDE = "「있음」이면 대출마다 남은 금액과 이자율을 적어 주세요";

const SHEET: ChecklistSpec = {
  kind: "policy-fund",
  version: "policy-fund-v3.2",
  title: "정책자금 체크리스트",
  header: [{ id: "staff", label: "사무장" }],
  groups: [
    {
      id: "check",
      title: "정부지원금 신청 전 확인",
      questions: [
        {
          id: "hasLoan",
          no: 1,
          say: "현재 대출 현황 (기대출)",
          bold: [],
          type: "one",
          cells: ["loan.has"],
          options: [
            { label: "있음", set: { "loan.has": "yes" } },
            { label: "없음", set: { "loan.has": "no" } },
          ],
        },
        {
          id: "loans",
          no: 1,
          say: "대출마다 남은 금액과 이자율을 적어 주세요",
          bold: [],
          type: "rows",
          cells: [],
          when: { cell: "loan.has", value: "yes" },
          list: "loans",
          rowLabel: "대출",
          addLabel: "대출 추가",
          maxRows: 50,
          blankRows: 1,
          fields: [
            { id: "lender", say: "대출기관", type: "text" },
            { id: "left", say: "대출 잔액", type: "int", after: "만원", min: 1, max: 999999 },
          ],
        },
        {
          id: "score",
          no: 2,
          say: "신용점수 (모르면 구간 체크)",
          sayMuted: "(모르면 구간 체크)",
          bold: [],
          type: "int",
          cells: ["credit.score"],
          after: "점",
          min: 1,
          max: 1000,
          options: [{ label: "모름", set: { "credit.score": "unknown" } }],
        },
      ],
    },
  ],
  cells: [
    { id: "loan.has", name: "대출", kind: "choice" },
    { id: "credit.score", name: "신용점수", kind: "int" },
  ],
};

const HAS = questionOf(SHEET, "hasLoan");
const LOANS = questionOf(SHEET, "loans");
const SCORE = questionOf(SHEET, "score");

function render(q: ChecklistQuestion, followUps: ChecklistQuestion[] = [], spec: ChecklistSpec = SHEET): HTMLElement {
  const ctx: QuestionCtx = {
    spec,
    form: formFromAnswers(spec, null, NOW),
    busy: false,
    styles: panelStyles("large"),
    digitsOnly: true,
    byField: {},
    uid: "t",
    edit: () => {},
    resetErrs: () => {},
  };
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(<ChecklistQuestionBlock q={q} ctx={ctx} followUps={followUps} />);
  return host;
}

describe("대출 줄 위 안내 글", () => {
  it("「있음」이면 … 글이 파란 글로 보이고, 줄 묶음의 이름도 그 글이다", () => {
    const host = render(HAS, [LOANS]);
    const say = [...host.querySelectorAll("p")].find((p) => p.textContent === GUIDE);
    expect(say?.className).toContain("text-wedly-accent-ink");
    const group = host.querySelector(`[role="group"][aria-labelledby="${say?.id}"]`);
    expect(group?.querySelector("p")?.textContent).toBe(GUIDE);
  });

  it("앞 질문에 맞는 선택지가 없으면 질문 글만 보인다", () => {
    const host = render(HAS, [{ ...LOANS, when: { cell: "loan.has", value: "etc" } }]);
    expect([...host.querySelectorAll("p")].map((p) => p.textContent)).toContain(LOANS.say);
  });
});

describe("질문 글의 회색 꼬리(sayMuted)", () => {
  it("꼬리만 회색이고 읽히는 글은 그대로다", () => {
    const say = render(SCORE).querySelector("p");
    expect(say?.textContent).toBe("신용점수 (모르면 구간 체크)");
    const gray = [...(say?.querySelectorAll("span") ?? [])].filter((s) => s.className.includes("text-wedly-muted"));
    expect(gray.map((s) => s.textContent)).toEqual(["(모르면 구간 체크)"]);
  });

  it("질문 글이 꼬리로 끝나지 않으면 회색 글을 만들지 않는다", () => {
    const say = render({ ...SCORE, sayMuted: "(다른 글)" }).querySelector("p");
    expect(say?.textContent).toBe("신용점수 (모르면 구간 체크)");
    expect(say?.querySelector(".text-wedly-muted")).toBeNull();
  });

  it("기업인증 질문은 지금 모양 그대로다", () => {
    const say = render(questionOf(CERT, "people"), [], CERT).querySelector("p");
    expect(say?.querySelector(".text-wedly-muted")).toBeNull();
  });
});

describe("질문지 확인", () => {
  const withMuted = (sayMuted: unknown) => ({
    ...SHEET,
    groups: [{ ...SHEET.groups[0], questions: [HAS, LOANS, { ...SCORE, sayMuted }] }],
  });

  it("회색 꼬리는 글자일 때만 받는다", () => {
    expect(isChecklistSpec(SHEET)).toBe(true);
    expect(isChecklistSpec(withMuted(undefined))).toBe(true);
    expect(isChecklistSpec(withMuted(3))).toBe(false);
  });
});
