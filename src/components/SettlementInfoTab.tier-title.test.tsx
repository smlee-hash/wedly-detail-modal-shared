// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import SettlementInfoTab from "./SettlementInfoTab";

// 차수 카드 제목 줄 금액 이름은 값을 가져온 칸의 이름이어야 한다(노션 4307b6a9 재작업).
// 일루아 정산 칸은 「성공보수」가 수식 칸이라, 제목 줄 금액은 「[컨설턴트] 성공보수 수수료」에서 온다.
afterEach(() => vi.unstubAllGlobals());

async function headerText(fields: object[], tier: object) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
    ok: true, status: 200, json: async () => ({ success: true, data: String(url).includes("fields") ? fields : {} }),
  })));
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(
    <SettlementInfoTab rawValue={JSON.stringify([tier])} onSave={() => {}} fieldsApiPath="/title-fields" configApiPath="/title-config"
      ratioBaseKey="a" ratioFeeKey="b" ratioBaseLabel="a" ratioFeeLabel="b" defaultScoreCards={[]} />,
  ));
  const text = host.querySelector("h4")!.parentElement!.parentElement!.textContent!;
  await act(async () => root.unmount());
  return text;
}

describe("차수 카드 제목 줄 금액 이름", () => {
  it("값을 가져온 칸 이름을 그대로 쓴다", async () => {
    const text = await headerText([
      { key: "매출", label: "성공보수", type: "formula" },
      { key: "컨설턴트수수료정산일", label: "[컨설턴트] 성공보수 수수료", type: "number", readOnly: true },
    ], { id: "t1", label: "1차 정산", 컨설턴트수수료정산일: 240000 });
    expect(text).toContain("[컨설턴트] 성공보수 수수료 240,000원");
  });

  it("칸 이름이 「성공보수」면 지금처럼 「성공보수」다", async () => {
    const text = await headerText(
      [{ key: "성공보수총액", label: "성공보수", type: "number" }],
      { id: "t1", label: "1차 정산", 성공보수총액: 300000 },
    );
    expect(text).toContain("성공보수 300,000원");
  });
});
