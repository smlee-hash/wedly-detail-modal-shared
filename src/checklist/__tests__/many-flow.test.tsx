// 정책자금 큰 창의 「여러 개 고르기」는 승인 시안 .big .cks 처럼 보기 수와 상관없이 줄바꿈 배치다(노션 NO.1003 W55).
// 보기 7개인 「나라 돈이면 어느 곳인가요?」가 두세 칸 격자로 바뀌면 시안과 다르다. 기업인증(작은 창)은 지금처럼 6개부터 격자다.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChecklistQuestionBlock } from "../ChecklistQuestionBody";
import type { QuestionCtx } from "../ChecklistRows";
import { formFromAnswers } from "../form-state";
import { panelStyles } from "../panel-styles";
import { NOW, POLICY, questionOf } from "./specs";

const AGENCY = questionOf(POLICY, "agency");

function render(size: "large" | "normal"): string {
  const ctx: QuestionCtx = {
    spec: POLICY,
    form: formFromAnswers(POLICY, null, NOW),
    busy: false,
    styles: panelStyles(size),
    digitsOnly: true,
    byField: {},
    uid: "t",
    edit: () => {},
    resetErrs: () => {},
  };
  return renderToStaticMarkup(<ChecklistQuestionBlock q={AGENCY} ctx={ctx} />);
}

/** 첫 체크칸을 감싼 상자의 클래스. */
function boxClass(html: string): string {
  const before = html.slice(0, html.indexOf('type="checkbox"'));
  const opens = [...before.matchAll(/<div\b[^>]*class="([^"]*)"/g)];
  return opens[opens.length - 1]?.[1] ?? "";
}

describe("여러 개 고르기 배치", () => {
  it("큰 창: 보기 7개여도 줄바꿈(flex-wrap), 격자 아님", () => {
    expect(AGENCY.options?.length).toBe(7);
    const cls = boxClass(render("large")).split(/\s+/);
    expect(cls).toContain("flex");
    expect(cls).toContain("flex-wrap");
    expect(cls).not.toContain("grid");
  });

  it("작은 창(기업인증과 같은 모양): 보기 6개부터 지금처럼 격자", () => {
    expect(boxClass(render("normal")).split(/\s+/)).toContain("grid");
  });
});
