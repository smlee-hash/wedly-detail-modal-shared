// 승인 시안(노션 NO.1003)은 body{line-height:1.45} 이고 단추·칸도 글꼴을 물려받는다 — 큰 창·바 글은 모두 글자 크기 × 1.45.
// 다른 값은 바 이름(.bar b 24px)과 질문 줄(.big .qt 26px — 번호 동그라미와 질문 글) 둘뿐이다.
// Tailwind 4 의 text-wedly-* 층은 제 줄 높이(--tw-leading 이 없을 때)를 쓰고 --tw-leading 은 물려받지 않으므로 글이 든 칸마다 leading 을 적는다.
// 시안의 단추·고르는 칸은 모두 손가락 모양(cursor:pointer)이다. 기업인증 창(normal)은 지금 값 그대로다.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { panelStyles, type PanelStyles } from "../panel-styles";

const words = (s: string) => s.split(/\s+/);
const large = panelStyles("large");
const normal = panelStyles("normal");

type TextKey = { [K in keyof PanelStyles]: PanelStyles[K] extends string ? K : never }[keyof PanelStyles];

const BODY_LEADING: TextKey[] = [
  "dialog",
  "title",
  "company",
  "closeX",
  "photoBtn",
  "sheetBtn",
  "menuItem",
  "followSay",
  "err",
  "chipOn",
  "chipOff",
  "check",
  "checkAlone",
  "checkInline",
  "input",
  "label",
  "unit",
  "rowHead",
  "rowDel",
  "rowFieldTitle",
  "addBtn",
  "msgBox",
  "btnSecondary",
  "btnPrimary",
];

const CLICKABLE: TextKey[] = [
  "closeX",
  "photoBtn",
  "sheetBtn",
  "menuItem",
  "chipOn",
  "chipOff",
  "check",
  "checkAlone",
  "checkInline",
  "rowDel",
  "addBtn",
  "btnSecondary",
  "btnPrimary",
];

describe("큰 창 줄 높이·손가락 모양", () => {
  it("글이 든 칸은 글자 크기 × 1.45", () => {
    for (const key of BODY_LEADING) {
      expect(words(large[key]), key).toContain("leading-[1.45]");
      expect(words(large[key]), key).not.toContain("leading-none");
    }
  });

  it("질문 줄(번호·질문 글)은 26px", () => {
    expect(words(large.qNo)).toContain("leading-[26px]");
    expect(words(large.qSay)).toContain("leading-[26px]");
  });

  it("누르는 칸은 손가락 모양, 막히면 기본 모양", () => {
    for (const key of CLICKABLE) {
      expect(words(large[key]), key).toContain("cursor-pointer");
    }
    for (const key of ["closeX", "photoBtn", "sheetBtn", "menuItem", "chipOn", "chipOff", "rowDel", "addBtn", "btnSecondary", "btnPrimary"] as const) {
      expect(large[key], key).toMatch(/disabled:cursor-default/);
    }
  });

  it("차림표 줄 글은 큰 창에서 줄 높이를 따로 정하지 않는다", () => {
    const src = readFileSync(new URL("../ChecklistDialog.tsx", import.meta.url), "utf8");
    expect(src).not.toContain('"block font-semibold leading-tight text-wedly-navy"');
  });

  it("기업인증 창은 지금 값 그대로", () => {
    for (const value of Object.values(normal)) {
      if (typeof value !== "string") continue;
      expect(words(value)).not.toContain("leading-[1.45]");
      expect(words(value)).not.toContain("leading-[26px]");
    }
    expect(normal.closeX).toContain("leading-none");
    expect(normal.btnPrimary).not.toContain("cursor-pointer");
  });
});

describe("바 줄 높이·손가락 모양", () => {
  const bar = readFileSync(new URL("../ChecklistBar.tsx", import.meta.url), "utf8");

  it("바 이름은 24px, 알약·설명·오른쪽 단추 글은 × 1.45", () => {
    expect(bar).toMatch(/text-wedly-page leading-\[24px\] font-bold/);
    for (const label of ["미작성", "작성 완료", "입력하기", "보기 · 수정", "다시 시도"]) {
      const at = bar.indexOf(label);
      const open = bar.lastIndexOf("<span", at);
      expect(bar.slice(open, at), label).toContain("leading-[1.45]");
    }
    expect(bar).toMatch(/text-wedly-sub leading-\[1\.45\]/);
  });

  it("바 단추는 손가락 모양", () => {
    expect(bar).toMatch(/"grow w-full [^"]*cursor-pointer[^"]*disabled:cursor-default/);
  });
});
