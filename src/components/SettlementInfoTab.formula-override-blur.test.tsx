// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import SettlementInfoTab from "./SettlementInfoTab";

// 수식 칸 수동 수정 — 눌렀다가 아무것도 고치지 않고 나오면 수동값을 남기지 않는다.
// 남기면 그 뒤 기준 금액이 바뀌어도 수식이 다시 계산되지 않는다(노션 4307b6a9 갈래 전체 리뷰).
let host: HTMLDivElement;
let root: Root;
const onSave = vi.fn<(json: string, previousJson?: string) => void>();

beforeEach(async () => {
  onSave.mockClear();
  const fields = [
    { key: "총액", label: "총액", type: "number" },
    { key: "수수료", label: "수수료", type: "formula", formula: [{ op: "+", unit: "column", columnKey: "총액" }, { op: "*", unit: "percent", value: 30 }] },
  ];
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
    ok: true, status: 200, json: async () => ({ success: true, data: String(url).includes("fields") ? fields : {} }),
  })));
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(
    <SettlementInfoTab rawValue={JSON.stringify([{ id: "t1", label: "1차 정산", 총액: 1000000 }])} onSave={onSave}
      isAdmin allowFormulaOverride fieldsApiPath="/blur-fields" configApiPath="/blur-config"
      ratioBaseKey="a" ratioFeeKey="b" ratioBaseLabel="a" ratioFeeLabel="b" defaultScoreCards={[]} />,
  ));
  onSave.mockClear();
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function openFormula(): Promise<HTMLInputElement> {
  const label = [...host.querySelectorAll<HTMLElement>("div[title]")].find((el) => el.textContent!.includes("(수식)"))!;
  await act(async () => label.parentElement!.querySelector<HTMLElement>(".cursor-pointer")!.click());
  return label.parentElement!.querySelector("input")!;
}
const leave = (input: HTMLInputElement) => act(async () => { input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });

it("고치지 않고 나오면 저장하지 않는다", async () => {
  await leave(await openFormula());
  expect(onSave).not.toHaveBeenCalled();
});

it("값을 고치고 나오면 수동값으로 저장한다", async () => {
  const input = await openFormula();
  input.value = "123456";
  await leave(input);
  expect(onSave).toHaveBeenCalledTimes(1);
  expect(JSON.parse(onSave.mock.calls[0][0])[0]).toMatchObject({ _ovr_수수료: 123456 });
});
