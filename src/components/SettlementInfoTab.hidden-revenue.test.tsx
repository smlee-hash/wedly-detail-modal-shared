// @vitest-environment jsdom
// 정산 탭이 숨기는 WEDLY 매출 칸 — 관리자가 같은 이름 칸을 다시 만들거나 이름을 바꿔 겹치게 하지 못한다.
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FieldDef } from "@wedly/ui-shared";
import SettlementInfoTab from "./SettlementInfoTab";

const props = { storagePrefix: "contract", ensureFirstTier: true, addButtonSuffixOverride: "계약", fieldsApiPath: "/hidden-fields", configApiPath: "/hidden-config", ratioBaseKey: "base", ratioFeeKey: "fee", ratioBaseLabel: "계약금", ratioFeeLabel: "수수료", defaultScoreCards: [] };
const BLOCKED_OVERLAP = "이 이름은 쓸 수 없습니다. 화면에 보이지 않는 WEDLY 매출 칸과 겹칩니다. 다른 이름을 입력해 주세요.";
const BLOCKED_HIDDEN_NAME = "이 이름은 쓸 수 없습니다. WEDLY 매출·매출…VAT 이름은 이 화면에서 숨겨지는 이름이라 쓸 수 없습니다. 다른 이름을 입력해 주세요.";

describe("정산 탭 — 숨긴 WEDLY 매출 칸과 겹치는 칸 막기", () => {
  let container: HTMLDivElement;
  let root: Root;
  let puts: { fields: FieldDef[] }[];
  let fields: FieldDef[];
  let error: ReturnType<typeof vi.spyOn>;
  const settle = () => new Promise<void>(resolve => setTimeout(resolve, 5));

  async function render() {
    await act(async () => {
      root.render(<SettlementInfoTab {...props} rawValue={JSON.stringify([{ id: "one", label: "1차 계약" }])} isAdmin allowColumnEdit
        hideSummaryCards={false} onSave={() => undefined} />);
      await settle();
    });
  }
  async function click(target: Element | null | undefined) {
    if (!target) throw new Error("Missing actual UI target");
    await act(async () => { target.dispatchEvent(new MouseEvent("click", { bubbles: true })); await settle(); });
  }
  async function type(input: HTMLInputElement | null, text: string) {
    if (!input) throw new Error("Missing input");
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    await act(async () => { setter?.call(input, text); input.dispatchEvent(new Event("input", { bubbles: true })); await settle(); });
  }
  const button = (text: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find(b => b.textContent?.trim() === text);
  const nameInput = () => document.querySelector<HTMLInputElement>('input[placeholder="예: 비고"]');
  const alertText = () => [...document.querySelectorAll('[role="alert"]')].map(el => el.textContent).join("|");
  async function openAdd(label: string) {
    await click(button("편집"));
    await click(button("+ 컬럼 추가"));
    await type(nameInput(), label);
  }
  async function openRename(currentLabel: string, label: string) {
    await click(button("편집"));
    const definition = [...container.querySelectorAll('[draggable="true"]')].find(el =>
      [...el.querySelectorAll("span")].some(span => span.textContent === currentLabel));
    await click([...definition!.querySelectorAll("button")].find(b => b.textContent === "이름 변경"));
    await type(nameInput(), label);
  }

  beforeEach(() => {
    container = document.createElement("div"); document.body.append(container); root = createRoot(container);
    puts = [];
    fields = [
      { key: "비고", label: "비고", type: "text" },
      { key: "매출VAT포함", label: "WEDLY 매출(VAT포함)", type: "number" },
      { key: "정산메모", label: "WEDLY 매출 메모", type: "text" },
    ];
    error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === "PUT") {
        puts.push(JSON.parse(String(init.body)));
        return { ok: true, json: async () => ({ success: true, data: null }) };
      }
      return { ok: true, json: async () => ({ success: true, data: url.includes("fields") ? fields : {} }) };
    }));
  });
  afterEach(async () => {
    await act(async () => root.unmount()); container.remove();
    error.mockRestore(); vi.unstubAllGlobals();
  });

  it("숨긴 칸과 같은 이름으로 새 칸을 만들면 저장하지 않고 이유를 보인다", async () => {
    await render();
    await openAdd("WEDLY 매출(VAT포함)");
    await click(button("확인"));
    expect(puts).toEqual([]);
    expect(alertText()).toContain(BLOCKED_OVERLAP);
    // 창은 열린 채 입력한 이름이 그대로 남아 고칠 수 있다.
    expect(nameInput()?.value).toBe("WEDLY 매출(VAT포함)");
  });

  it("저장하면 다시 숨겨질 「매출…VAT」 이름은 숨겨지는 이름이라 못 쓴다는 이유를 바로 말한다(숨긴 칸이 없어도 동일)", async () => {
    fields = [{ key: "비고", label: "비고", type: "text" }];
    await render();
    await openAdd("매출 VAT 합계");
    await click(button("확인"));
    expect(puts).toEqual([]);
    expect(alertText()).toContain(BLOCKED_HIDDEN_NAME);
  });

  it("이름을 고치면 안내가 사라지고, 겹치지 않는 이름은 그대로 저장된다", async () => {
    await render();
    await openAdd("WEDLY 매출(VAT포함)");
    await click(button("확인"));
    await type(nameInput(), "정산메모");
    expect(alertText()).not.toContain(BLOCKED_OVERLAP);
    await click(button("확인"));
    expect(puts).toHaveLength(1);
    const saved = puts[0].fields;
    // 숨긴 칸은 그대로 다시 끼우고, 새 칸 키는 숨긴 칸 키(정산메모)와 겹치지 않는다.
    expect(saved.map(f => f.key)).toEqual(["비고", "매출VAT포함", "정산메모", "정산메모_2"]);
    expect(saved.at(-1)?.label).toBe("정산메모");
  });

  it("보이는 칸의 이름을 숨긴 칸 이름으로 바꾸면 겹침 이유를, 숨겨지는 이름으로 바꾸면 숨겨짐 이유를 보인다", async () => {
    await render();
    await openRename("비고", "WEDLY 매출(VAT포함)");
    await click(button("확인"));
    expect(puts).toEqual([]);
    expect(alertText()).toContain(BLOCKED_OVERLAP);

    await type(nameInput(), "매출 VAT 합계");
    await click(button("확인"));
    expect(puts).toEqual([]);
    expect(alertText()).toContain(BLOCKED_HIDDEN_NAME);
  });
});
