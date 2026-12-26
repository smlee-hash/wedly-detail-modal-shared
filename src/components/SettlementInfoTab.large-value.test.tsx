// @vitest-environment jsdom
// 노션 42a7 (이아영 12/24) — 수수료율이 100% 를 넘거나 금액이 100억 원 이상이면 저장 전에 경고 창을 띄운다.
//   실제 차수 카드(SettlementInfoTab)의 실제 숫자 칸과 실제 저장 콜백(onSave)만 쓴다.
import React, { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FieldDef } from "@wedly/ui-shared";
import SettlementInfoTab from "./SettlementInfoTab";

const fields: FieldDef[] = [
  { key: "환급액", label: "국세환급액", type: "number" },
  { key: "요율", label: "환급액 비율", type: "percent" },
  { key: "메모", label: "메모", type: "text" },
];
const props = { storagePrefix: "contract", ensureFirstTier: true, addButtonSuffixOverride: "계약", fieldsApiPath: "/large-fields", configApiPath: "/large-config", ratioBaseKey: "base", ratioFeeKey: "fee", ratioBaseLabel: "계약금", ratioFeeLabel: "수수료", defaultScoreCards: [], hideSummaryCards: true };
const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;

describe("큰 값 저장 경고", () => {
  let container: HTMLDivElement;
  let root: Root;
  let saves: { raw: string; intent: { fieldKey: string } | undefined }[];
  let fieldDefs: FieldDef[];
  const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 5));
  async function render(tiers: Record<string, unknown>[] | null, extra: Record<string, unknown> = {}) {
    await act(async () => {
      root.render(<StrictMode><SettlementInfoTab {...props} {...extra} rawValue={tiers === null ? null : JSON.stringify(tiers)} onSave={(raw: string, intent?: { fieldKey: string }) => { saves.push({ raw, intent }); }} /></StrictMode>);
      await settle();
    });
  }
  const box = (label: string) => document.querySelector(`[title="${label}"]`)?.parentElement as HTMLDivElement;
  const shown = (label: string) => box(label).querySelector(".cursor-pointer")?.textContent;
  const dialog = () => document.querySelector<HTMLElement>('[role="alertdialog"]');
  async function edit(label: string, value: string) {
    await act(async () => { box(label).querySelector(".cursor-pointer")!.dispatchEvent(new MouseEvent("click", { bubbles: true })); await settle(); });
    const input = box(label).querySelector("input")!;
    await act(async () => {
      valueSetter.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      await settle();
    });
  }
  async function press(label: string) {
    const button = [...dialog()!.querySelectorAll("button")].find((b) => b.textContent === label)!;
    await act(async () => { button.click(); await settle(); });
  }
  beforeEach(() => {
    container = document.createElement("div"); document.body.append(container); root = createRoot(container); saves = []; fieldDefs = fields;
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("fetch", vi.fn(async (url: string | URL | Request) => ({ ok: true, json: async () => ({ success: true, data: String(url).includes("fields") ? fieldDefs : {} }) })));
  });
  afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("100%·100억 원 미만은 지금처럼 바로 저장한다", async () => {
    await render([{ id: "one", label: "1차", 요율: 30, 환급액: 1 }]);
    await edit("환급액 비율", "100");
    await edit("국세환급액", "9999999999");
    expect(dialog()).toBeNull();
    expect(saves).toHaveLength(2);
  });

  it("100% 를 넘으면 저장하지 않고 묻고, 「취소」면 원래 값으로 돌아간다", async () => {
    await render([{ id: "one", label: "1차", 요율: 30 }]);
    await edit("환급액 비율", "300");
    expect(saves).toEqual([]);
    expect(dialog()!.textContent).toContain("1차 계약 · 환급액 비율");
    expect(dialog()!.textContent).toContain("300%");
    expect(document.activeElement).toBe(dialog()); // Enter 가 단추까지 누르지 않게 초점은 창에 둔다
    await press("취소");
    expect(dialog()).toBeNull();
    expect(saves).toEqual([]);
    expect(shown("환급액 비율")).toBe("30%");
  });

  it("100억 원 이상이면 묻고, 「그래도 저장」이면 직접 고친 기록과 함께 한 번 저장한다. 같은 값은 다시 묻지 않는다", async () => {
    await render([{ id: "one", label: "1차", 환급액: 100, 메모: "" }]);
    await edit("국세환급액", "10000000000");
    expect(saves).toEqual([]);
    expect(dialog()!.textContent).toContain("10,000,000,000원");
    await press("그래도 저장");
    expect(dialog()).toBeNull();
    expect(saves).toHaveLength(1);
    expect(JSON.parse(saves[0].raw)[0].환급액).toBe(10_000_000_000);
    expect(saves[0].intent?.fieldKey).toBe("환급액");
    await edit("환급액 비율", "10");
    expect(dialog()).toBeNull();
    expect(saves).toHaveLength(2);
    expect(JSON.parse(saves[1].raw)[0]).toMatchObject({ 환급액: 10_000_000_000, 요율: 10 });
  });

  it("이미 저장된 큰 값은 다른 칸을 고칠 때 묻지 않는다", async () => {
    await render([{ id: "one", label: "1차", 환급액: 20_000_000_000, 요율: 30 }]);
    await edit("환급액 비율", "20");
    expect(dialog()).toBeNull();
    expect(saves).toHaveLength(1);
  });

  it("Esc 는 취소다 — 초점이 창 밖으로 빠졌어도 닫히고, 뒤의 상세창까지 닫히지 않게 바깥으로 넘기지 않는다", async () => {
    await render([{ id: "one", label: "1차", 요율: 30 }]);
    await edit("환급액 비율", "300");
    const outer = vi.fn();
    document.addEventListener("keydown", outer);
    await act(async () => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); await settle(); });
    document.removeEventListener("keydown", outer);
    expect(outer).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();
    expect(saves).toEqual([]);
    expect(shown("환급액 비율")).toBe("30%");
  });

  it("창이 떠 있는 동안 저장된 값이 바뀌면 「그래도 저장」을 눌러도 덮어쓰지 않고 다시 입력하라고 알린다", async () => {
    // 같은 id 가 둘인 옛 자료에서도 다른 차수에 섞이지 않는다. 카드는 최신 차수가 위라 첫 칸은 2차다.
    const tiers = (memo: string) => [{ id: "dup", label: "1차", 요율: 10, 메모: memo }, { id: "dup", label: "2차", 요율: 20 }];
    await render(tiers("옛"));
    await edit("환급액 비율", "300");
    await render(tiers("남이 고침"));
    await press("그래도 저장");
    expect(saves).toEqual([]);
    expect(dialog()).toBeNull();
    expect(document.body.textContent).toContain("자료가 바뀌어 저장하지 않았습니다");
    expect(shown("환급액 비율")).toBe("20%");
  });

  it("값이 그대로인 새로 그리기 뒤에는 「그래도 저장」이 그대로 저장한다", async () => {
    await render([{ id: "one", label: "1차", 요율: 30 }]);
    await edit("환급액 비율", "300");
    await render([{ id: "one", label: "1차", 요율: 30 }], { row: { base: 1 } });
    await press("그래도 저장");
    expect(JSON.parse(saves[0].raw)[0].요율).toBe(300);
  });

  it("자동 계산은 큰 값을 채우지 않는다 — 열자마자 창이 뜨거나 「취소」해도 다시 뜨지 않는다", async () => {
    fieldDefs = [{ key: "성공보수총액", label: "성공보수", type: "number" }, { key: "컨설턴트수수료", label: "컨설턴트 수수료", type: "number" }];
    const row = { base: 100, fee: 30 };
    await render([{ id: "one", label: "1차", 성공보수총액: 15_000_000_000, 컨설턴트수수료: null }], { row });
    expect(dialog()).toBeNull();
    expect(saves).toEqual([]);
    await render([{ id: "one", label: "1차", 성공보수총액: 1_000_000, 컨설턴트수수료: null }], { row });
    expect(JSON.parse(saves[0].raw)[0].컨설턴트수수료).toBeGreaterThan(0);
  });

  it("저장 안 한 첫 칸 초안에서도 같은 순서로 묻고, 취소하면 초안으로 남는다", async () => {
    await render(null);
    await edit("환급액 비율", "300");
    await press("취소");
    expect(saves).toEqual([]);
    await edit("환급액 비율", "300");
    await press("그래도 저장");
    expect(saves).toHaveLength(1);
    expect(JSON.parse(saves[0].raw)[0].요율).toBe(300);
  });
});
