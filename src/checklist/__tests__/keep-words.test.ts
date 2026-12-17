// 승인 시안(노션 NO.1003)은 body{word-break:keep-all;overflow-wrap:anywhere} — 한글 낱말 가운데서 줄을 바꾸지 않는다.
// 큰 창은 창 뿌리, 바는 바 묶음에 걸고 안쪽 글은 그 값을 물려받는다(break-words 로 덮으면 overflow-wrap 이 달라진다).
// 기업인증 창(normal)은 지금 값 그대로다.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { panelStyles } from "../panel-styles";

const KEEP = ["break-keep", "[overflow-wrap:anywhere]"];
const words = (s: string) => s.split(/\s+/);

describe("낱말 단위 줄바꿈", () => {
  it("큰 창 뿌리에 keep-all·anywhere", () => {
    expect(words(panelStyles("large").dialog)).toEqual(expect.arrayContaining(KEEP));
  });

  it("큰 창 안쪽 글은 뿌리 값을 덮지 않는다", () => {
    const large = panelStyles("large");
    for (const key of ["qSay", "msgBox", "checkText"] as const) {
      expect(words(large[key]), key).not.toContain("break-words");
      expect(words(large[key]), key).not.toContain("break-keep");
    }
  });

  it("바 묶음에 keep-all·anywhere, 바 설명 줄은 물려받는다", () => {
    const bars = readFileSync(new URL("../ChecklistBars.tsx", import.meta.url), "utf8");
    expect(bars).toContain('const KEEP_WORDS = "break-keep [overflow-wrap:anywhere]"');
    expect(bars).toMatch(/className=\{`grid grid-cols-1 [^`]*\$\{KEEP_WORDS\}`\}/);
    const bar = readFileSync(new URL("../ChecklistBar.tsx", import.meta.url), "utf8");
    expect(bar).not.toMatch(/break-words|break-keep/);
  });

  it("기업인증 창은 지금 값 그대로", () => {
    const normal = panelStyles("normal");
    expect(words(normal.dialog)).not.toContain("break-keep");
    expect(normal.qSay).toContain("break-words");
    expect(normal.msgBox).toContain("break-words");
    expect(normal.checkText).toBe("min-w-0 break-words");
  });
});
