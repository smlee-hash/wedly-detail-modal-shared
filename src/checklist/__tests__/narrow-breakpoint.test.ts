// 승인 시안(노션 NO.1003)의 좁은 화면은 @media (max-width:680px) — 680px 까지 좁은 모양이다.
// Tailwind 4 의 max-[680px] 은 「680px 미만」이라 680px 에서 넓은 모양이 남는다. 큰 창·바는 max-[681px] 을 써서
// 넓은 모양(min-[681px])과 꼭 맞물리게 한다. 기업인증 창(normal)은 지금 값 그대로다.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { panelStyles, type PanelSize } from "../panel-styles";

const narrow = (s: string) => s.match(/max-\[\d+px\]:/g) ?? [];
const used = (size: PanelSize) => new Set(Object.values(panelStyles(size)).flatMap((v) => (typeof v === "string" ? narrow(v) : [])));

describe("좁은 화면 기준은 680px 이하", () => {
  it("큰 창 클래스는 모두 max-[681px]", () => {
    expect(used("large")).toEqual(new Set(["max-[681px]:"]));
  });

  it("체크리스트 바도 max-[681px]", () => {
    const src = readFileSync(new URL("../ChecklistBar.tsx", import.meta.url), "utf8");
    expect(new Set(narrow(src))).toEqual(new Set(["max-[681px]:"]));
  });

  it("기업인증 창은 지금 값(max-[680px]) 그대로", () => {
    expect(used("normal")).toEqual(new Set(["max-[680px]:"]));
  });
});
