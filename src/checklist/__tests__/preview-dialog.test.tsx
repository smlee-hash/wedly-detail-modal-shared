// @vitest-environment jsdom
// 정책자금 창은 승인 시안(노션 NO.1003) 그대로 다룬다 — 닫으면 저장하지 않은 답을 버리고, 막·차림표 바깥 누름으로는 닫히지 않으며,
// ESC 는 차림표가 열려 있어도 창을 닫고, 알림 줄은 선택지·네모를 고를 때만 지우고, 숫자 칸은 숫자 아닌 글자를 바로 지운다(8자리까지).
// 기업인증 창은 지금 그대로다(막을 누르면 닫힘).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChecklistBars } from "../ChecklistBars";
import type { ChecklistClient } from "../client";
import type { ChecklistKind } from "../types";
import { CERT, POLICY, policySaved } from "./specs";

const FIX_RED = "빨간 글씨 칸을 고친 뒤 다시 눌러 주세요.";

let root: Root, host: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function fakeClient(kind: ChecklistKind = "policy-fund"): ChecklistClient {
  return {
    biznoOfRow: () => "1234567890",
    loadChecklist: async () => ({ ok: true, spec: kind === "cert" ? CERT : POLICY, saved: null }),
    saveChecklist: async (_row, answers) => ({ ok: true, saved: policySaved({ answers }) }),
    readChecklistFile: async () => ({ ok: false, message: "안 씀" }),
    fetchChecklistSheet: async () => ({ ok: false, message: "안 씀" }),
  };
}

const dialog = () => document.body.querySelector<HTMLElement>('[role="dialog"]');
const dialogCount = () => document.body.querySelectorAll('[role="dialog"]').length;
const menuCount = () => document.body.querySelectorAll('[role="menu"]').length;
const notice = () => document.body.querySelector('[role="dialog"] [role="status"]')?.textContent ?? "";
const pressed = (text: string) => button(text).getAttribute("aria-pressed");
const numberInputs = () => [...document.body.querySelectorAll<HTMLInputElement>('[role="dialog"] input[inputmode="numeric"]')];

function button(text: string): HTMLButtonElement {
  const found = [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
  if (!found) throw new Error(`단추 없음: ${text}`);
  return found;
}

async function click(el: Element) {
  await act(async () => (el as HTMLElement).click());
}

async function type(input: HTMLInputElement, text: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    set.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function escape() {
  await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
}

async function openBar(id: string, client = fakeClient(), kind: ChecklistKind = "policy-fund") {
  await act(async () => root.render(<ChecklistBars row={{ _id: id }} entries={[{ kind, client }]} />));
  await click(document.body.querySelector("button[aria-haspopup]")!);
  expect(dialogCount()).toBe(1);
}

describe("정책자금 창 — 닫으면 저장하지 않은 답을 버린다", () => {
  it.each([
    ["닫기", () => click(button("닫기"))],
    ["×", () => click(document.body.querySelector('[role="dialog"] button[aria-label="닫기"]')!)],
    ["ESC", escape],
  ])("%s 로 닫았다 다시 열면 마지막 저장본(없으면 빈 창)", async (_how, close) => {
    await openBar(`discard-${_how}`);
    await click(button("예"));
    expect(button("지우기").textContent).toBe("지우기");
    await close();
    expect(dialog()).toBeNull();
    await click(document.body.querySelector("button[aria-haspopup]")!);
    expect(pressed("예")).toBe("false");
    expect([...document.body.querySelectorAll("button")].some((b) => b.textContent?.includes("지우기"))).toBe(false);
  });

  it("저장한 뒤 고치다 닫으면 저장한 답으로 돌아간다", async () => {
    await openBar("discard-after-save");
    await click(button("아니오"));
    await click(button("저장"));
    await click(button("예"));
    await click(button("닫기"));
    await click(document.body.querySelector("button[aria-haspopup]")!);
    expect(pressed("아니오")).toBe("true");
    expect(pressed("예")).toBe("false");
  });

  it("저장 응답 전에 닫아도 다시 열면 저장한 답이 보이고 알림은 없다", async () => {
    let finish: () => void = () => {};
    const client = fakeClient();
    const save = client.saveChecklist;
    client.saveChecklist = (...args) => new Promise((done) => (finish = () => done(save(...args))));
    await openBar("discard-slow-save", client);
    await click(button("아니오"));
    await click(button("저장"));
    await click(button("닫기"));
    await act(async () => finish());
    await click(document.body.querySelector("button[aria-haspopup]")!);
    expect(pressed("아니오")).toBe("true");
    expect(notice()).toBe("");
  });
});

describe("정책자금 창 — 막·차림표·ESC", () => {
  it("창 바깥 막을 눌러도 닫히지 않는다", async () => {
    await openBar("backdrop");
    await click(dialog()!.parentElement!);
    expect(dialogCount()).toBe(1);
  });

  it("차림표는 같은 단추로만 닫히고 바깥 누름으로는 닫히지 않는다", async () => {
    await openBar("menu");
    await click(button("PDF · 인쇄 ▾"));
    expect(menuCount()).toBe(1);
    await act(async () => document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
    expect(menuCount()).toBe(1);
    await click(button("PDF · 인쇄 ▾"));
    expect(document.body.querySelector('[role="menu"]')).toBeNull();
  });

  it("차림표가 열려 있어도 ESC 는 창을 닫는다", async () => {
    await openBar("menu-esc");
    await click(button("PDF · 인쇄 ▾"));
    await escape();
    expect(dialog()).toBeNull();
  });

  it("윗줄 단추·차림표는 그림 없이 글자뿐이다", async () => {
    await openBar("toolbar");
    await click(button("PDF · 인쇄 ▾"));
    expect(button("사진·PDF로 채우기").querySelector("svg")).toBeNull();
    expect(button("PDF · 인쇄 ▾").querySelector("svg")).toBeNull();
    expect(document.body.querySelector('[role="menu"] svg')).toBeNull();
  });

  it("차림표 줄은 남색 굵은 글이다", async () => {
    await openBar("menu-items");
    await click(button("PDF · 인쇄 ▾"));
    const items = [...document.body.querySelectorAll('[role="menu"] [role="menuitem"]')];
    expect(items.map((b) => b.textContent?.trim())).toEqual(["PDF 다운로드", "인쇄"]);
    for (const b of items) expect(b.className.split(/\s+/)).toEqual(expect.arrayContaining(["font-semibold", "text-wedly-navy"]));
  });

  it("사진 단추와 × 는 마우스를 올려도 바탕·글자색이 시안 그대로다", async () => {
    await openBar("hover-keep");
    const photo = button("사진·PDF로 채우기").className.split(/\s+/);
    expect(photo).toContain("bg-wedly-bg-blue/25");
    expect(photo.filter((c) => c.startsWith("hover:"))).toEqual([]);
    const x = document.body.querySelector('[role="dialog"] button[aria-label="닫기"]')!.className.split(/\s+/);
    expect(x).toContain("hover:bg-wedly-bg-gray");
    expect(x).not.toContain("hover:text-wedly-t1");
  });
});

describe("정책자금 창 — 알림 줄", () => {
  it("글자 입력으로는 「저장했습니다.」가 남고 선택지를 고르면 지워진다", async () => {
    await openBar("notice-type");
    await click(button("아니오"));
    await click(button("저장"));
    await type(numberInputs()[0], "700");
    expect(notice()).toBe("저장했습니다.");
    await click(button("예"));
    expect(notice()).toBe("");
  });

  it("빨간 알림은 칸을 고쳐도 남고, 선택지를 고르면 줄만 지워지고 칸의 빨간 글은 남는다", async () => {
    await openBar("notice-error");
    await type(numberInputs()[0], "1500");
    await click(button("저장"));
    expect(notice()).toBe(FIX_RED);
    await type(numberInputs()[0], "15000");
    expect(notice()).toBe(FIX_RED);
    await click(button("저장"));
    await click(button("아니오"));
    expect(notice()).toBe("");
    expect(dialog()!.textContent).toContain("0에서 1000 사이 숫자로 적어 주세요.");
  });
});

describe("정책자금 숫자 칸", () => {
  it("숫자 아닌 글자를 바로 지우고 8자리까지만 받는다", async () => {
    await openBar("digits");
    const score = numberInputs()[0];
    await type(score, "7a4,2");
    expect(numberInputs()[0].value).toBe("742");
    await type(numberInputs()[0], "12345678");
    expect(numberInputs()[0].value).toBe("12345678");
    await type(numberInputs()[0], "123456789");
    expect(numberInputs()[0].value).toBe("12345678");
  });

  it("대출의 년·월 칸은 76px 이다", async () => {
    await openBar("month-width");
    await click(button("예"));
    const year = document.body.querySelector<HTMLInputElement>('input[aria-label="년"]')!;
    const month = document.body.querySelector<HTMLInputElement>('input[aria-label="월"]')!;
    expect(year.className.split(/\s+/)).toContain("w-[76px]");
    expect(month.className.split(/\s+/)).toContain("w-[76px]");
  });
});

describe("기업인증 창은 지금 그대로", () => {
  it("막을 누르면 닫히고 윗줄 단추에 그림이 있다", async () => {
    await openBar("cert-backdrop", fakeClient("cert"), "cert");
    expect(button("PDF · 인쇄").querySelectorAll("svg").length).toBe(2);
    expect(button("사진·PDF로 채우기").className.split(/\s+/)).toEqual(expect.arrayContaining(["bg-wedly-bg-blue/40", "hover:bg-wedly-bg-blue/70"]));
    expect(document.body.querySelector('[role="dialog"] button[aria-label="닫기"]')!.className.split(/\s+/)).toContain("hover:text-wedly-t1");
    await click(dialog()!.parentElement!);
    expect(dialog()).toBeNull();
  });
});
