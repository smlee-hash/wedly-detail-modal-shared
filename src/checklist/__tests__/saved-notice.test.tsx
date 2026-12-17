// @vitest-environment jsdom
// 「저장했습니다.」는 방금 저장한 그 창에서만 보인다(노션 NO.1003 승인 시안 — 창을 다시 열거나 답을 고르면 알림 줄이 없다).
// 닫았다 다시 열거나 저장 뒤 답을 또 고쳤는데 남아 있으면 고친 답까지 저장된 것으로 읽힌다.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChecklistBars } from "../ChecklistBars";
import type { ChecklistClient } from "../client";
import { CHECKLIST_KIND_CONFIG } from "../kinds";
import { POLICY_V1, policySavedV1 } from "./specs";

const SAVED = CHECKLIST_KIND_CONFIG["policy-fund"].savedMessage;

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

function fakeClient(): ChecklistClient {
  return {
    biznoOfRow: () => "1234567890",
    loadChecklist: async () => ({ ok: true, spec: POLICY_V1, saved: null }),
    saveChecklist: async (_row, answers) => ({ ok: true, saved: policySavedV1({ answers }) }),
    readChecklistFile: async () => ({ ok: false, message: "안 씀" }),
    fetchChecklistSheet: async () => ({ ok: false, message: "안 씀" }),
  };
}

function button(text: string): HTMLButtonElement {
  const found = [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
  if (!found) throw new Error(`단추 없음: ${text}`);
  return found;
}

function notice(): string {
  return document.body.querySelector('[role="dialog"] [role="status"]')?.textContent ?? "";
}

async function click(el: HTMLElement) {
  await act(async () => el.click());
}

async function openAndSave(id: string) {
  await act(async () => root.render(<ChecklistBars row={{ _id: id }} entries={[{ kind: "policy-fund", client: fakeClient() }]} />));
  await click(document.body.querySelector<HTMLButtonElement>("button[aria-haspopup]")!);
  await click(button("아니오"));
  await click(button("저장"));
  expect(notice()).toBe(SAVED);
}

describe("저장 알림 줄", () => {
  it("닫았다 다시 열면 「저장했습니다.」가 없다", async () => {
    await openAndSave("notice-reopen");
    await click(button("닫기"));
    expect(document.body.querySelectorAll('[role="dialog"]').length).toBe(0);
    await click(document.body.querySelector<HTMLButtonElement>("button[aria-haspopup]")!);
    expect(document.body.querySelectorAll('[role="dialog"]').length).toBe(1);
    expect(notice()).toBe("");
  });

  it("저장 응답을 기다리는 동안 닫았다가 다시 열어도 「저장했습니다.」가 없다", async () => {
    let finish: () => void = () => {};
    const client = fakeClient();
    const save = client.saveChecklist;
    client.saveChecklist = (...args) => new Promise((done) => (finish = () => done(save(...args))));
    await act(async () => root.render(<ChecklistBars row={{ _id: "notice-slow" }} entries={[{ kind: "policy-fund", client }]} />));
    await click(document.body.querySelector<HTMLButtonElement>("button[aria-haspopup]")!);
    await click(button("아니오"));
    await click(button("저장"));
    await click(button("닫기"));
    await act(async () => finish());
    await click(document.body.querySelector<HTMLButtonElement>("button[aria-haspopup]")!);
    expect(document.body.querySelectorAll('[role="dialog"]').length).toBe(1);
    expect(notice()).toBe("");
  });

  it("저장 뒤 답을 또 고르면 「저장했습니다.」가 사라진다", async () => {
    await openAndSave("notice-edit");
    await click(button("예"));
    expect(notice()).toBe("");
  });
});
