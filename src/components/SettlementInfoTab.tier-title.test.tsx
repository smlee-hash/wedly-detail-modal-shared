// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import SettlementInfoTab from "./SettlementInfoTab";

// 차수 카드 제목 줄 금액 이름은 값을 가져온 칸의 이름이어야 한다(노션 4307b6a9 재작업).
// 일루아 정산 칸은 「성공보수」가 수식 칸이라, 제목 줄 금액은 「[컨설턴트] 성공보수 수수료」에서 온다.
afterEach(() => vi.unstubAllGlobals());

async function headerText(fields: object[], tier: object, inspect?: (row: Element) => void) {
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
  const row = host.querySelector("h4")!.parentElement!.parentElement!;
  const text = row.textContent!;
  inspect?.(row);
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

  it("좁은 화면에서는 금액이 제목을 덮지 않고 아래 줄로 내려갈 수 있다", async () => {
    // jsdom 은 폭을 재지 못해, 줄 바꿈을 만드는 세 가지(줄 바꿈 허용·왼쪽 flex-auto·오른쪽 ml-auto)를 지킨다.
    // 왼쪽이 flex-1(기준 폭 0)로 돌아가면 줄이 안 바뀌고 제목이 눌린다.
    let classes: string[] = [];
    await headerText(
      [{ key: "컨설턴트수수료정산일", label: "[컨설턴트] 성공보수 수수료", type: "number", readOnly: true }],
      { id: "t1", label: "1차 정산", 컨설턴트수수료정산일: 24000000 },
      (row) => { classes = [row.className, row.firstElementChild!.className, row.lastElementChild!.className]; },
    );
    const [row, left, right] = classes.map((c) => c.split(/\s+/));
    expect(row).toContain("flex-wrap");
    expect(left).toContain("flex-auto");
    expect(right).toContain("ml-auto");
    // 칸 이름이 아주 길어도 삭제 단추가 카드 밖으로 밀리지 않게, 금액 쪽은 줄어들 수 있어야 한다.
    expect(right).toContain("min-w-0");
    expect(right).not.toContain("flex-shrink-0");
  });

  it("금액이 없는 카드(계약·환불)의 제목 줄 모양은 그대로다", async () => {
    let classes: string[] = [];
    await headerText(
      [{ key: "비고", label: "비고", type: "text" }],
      { id: "t1", label: "1차 환불", 비고: "" },
      (row) => { classes = [row.className, row.firstElementChild!.className, row.lastElementChild!.className]; },
    );
    const [row, left, right] = classes.map((c) => c.split(/\s+/));
    expect(row).not.toContain("flex-wrap");
    expect(left).toContain("flex-1");
    expect(right).toContain("flex-shrink-0");
  });

  it("칸 이름이 「성공보수」면 지금처럼 「성공보수」다", async () => {
    const text = await headerText(
      [{ key: "성공보수총액", label: "성공보수", type: "number" }],
      { id: "t1", label: "1차 정산", 성공보수총액: 300000 },
    );
    expect(text).toContain("성공보수 300,000원");
  });
});
