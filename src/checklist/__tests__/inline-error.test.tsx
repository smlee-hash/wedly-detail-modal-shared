// 정책자금 큰 창에서 한 줄에 놓인 답(예·아니오, 숫자)의 빨간 글은 승인 시안대로 답 칸 바로 아래에 붙는다(노션 NO.1003 S05).
// 질문 글 쪽 아래로 떨어지면 신용점수 칸에서 먼 왼쪽에 뜬다. 기업인증(작은 창)은 지금 모양 그대로다.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChecklistQuestionBlock } from "../ChecklistQuestionBody";
import type { QuestionCtx } from "../ChecklistRows";
import { formFromAnswers } from "../form-state";
import { panelStyles } from "../panel-styles";
import { NOW, POLICY_V1, questionOf } from "./specs";

const SCORE = questionOf(POLICY_V1, "score");
const ERR = "0에서 1000 사이 숫자로 적어 주세요.";

function render(size: "large" | "normal"): string {
  const ctx: QuestionCtx = {
    spec: POLICY_V1,
    form: formFromAnswers(POLICY_V1, null, NOW),
    busy: false,
    styles: panelStyles(size),
    digitsOnly: true,
    byField: { "credit.score": ERR },
    uid: "t",
    edit: () => {},
    resetErrs: () => {},
  };
  return renderToStaticMarkup(<ChecklistQuestionBlock q={SCORE} ctx={ctx} />);
}

/** 빨간 글을 감싼 바로 위 상자의 클래스. */
function errParentClass(html: string): string {
  const stack: string[] = [];
  for (const m of html.slice(0, html.indexOf(ERR)).matchAll(/<div\b([^>]*)>|<\/div>/g)) {
    if (m[0] === "</div>") stack.pop();
    else stack.push((/class="([^"]*)"/.exec(m[1])?.[1] ?? "").replace(/&gt;/g, ">").replace(/&amp;/g, "&"));
  }
  return stack[stack.length - 1] ?? "";
}

describe("한 줄 답의 빨간 글 자리", () => {
  it("큰 창: 신용점수 칸과 같은 답 상자 안, 칸 바로 아래", () => {
    const html = render("large");
    expect(html).toContain(ERR);
    expect(errParentClass(html)).toBe(panelStyles("large").qAnswer);
    expect(html.indexOf("<input")).toBeLessThan(html.indexOf(ERR));
  });

  it("작은 창(기업인증과 같은 모양): 지금처럼 답 아래 본문에", () => {
    expect(errParentClass(render("normal"))).toBe(panelStyles("normal").qBody);
  });

  it("큰 창 질문 글은 낱말 중간에서 줄을 바꾸지 않는다(창 뿌리의 keep-all 을 물려받음)", () => {
    expect(panelStyles("large").dialog.split(/\s+/)).toContain("break-keep");
    expect(panelStyles("large").qSay.split(/\s+/)).not.toContain("break-words");
    expect(panelStyles("normal").dialog.split(/\s+/)).not.toContain("break-keep");
    expect(panelStyles("normal").qSay.split(/\s+/)).not.toContain("break-keep");
  });
});
