// @vitest-environment jsdom
// 정책자금 창은 승인 시안 2판(노션 NO.1003, 대표님 PDF 12/17) 그대로 다룬다 — 닫으면 저장하지 않은 답을 버리고, 막·차림표 바깥 누름으로는 닫히지 않으며,
// ESC 는 차림표가 열려 있어도 창을 닫고, 알림 줄은 선택지·네모를 고를 때만 지우고, 숫자 칸은 숫자 아닌 글자를 바로 지운다(max 의 자릿수까지).
// 머리 칸 넷·밑줄 글 칸·「모름」 숫자 칸·처음부터 펼친 빈 줄 하나도 여기서 본다. 기업인증 창은 지금 그대로다(막을 누르면 닫힘).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChecklistBars } from "../ChecklistBars";
import type { ChecklistClient } from "../client";
import type { ChecklistAnswers, ChecklistKind } from "../types";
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
const labelled = (name: string) => {
  const found = document.body.querySelector<HTMLInputElement>(`[role="dialog"] input[aria-label="${name}"]`);
  if (!found) throw new Error(`칸 없음: ${name}`);
  return found;
};
const headInput = (label: string) => {
  const lab = [...document.body.querySelectorAll<HTMLLabelElement>('[role="dialog"] label')].find((l) => l.textContent?.trim() === label);
  if (!lab) throw new Error(`머리 칸 없음: ${label}`);
  return document.getElementById(lab.htmlFor) as HTMLInputElement;
};
/** 신용점수 숫자 칸 옆 「모름」 — 앞 묶음의 여러 개 고르기에도 「모름」 네모가 있어 숫자 칸과 같은 줄에서 찾는다. */
const unknownBox = () => {
  const line = numberInputs()[0].parentElement!.parentElement!;
  const lab = [...line.querySelectorAll("label")].find((l) => l.textContent?.trim() === "모름");
  return lab!.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
};
const rowDeletes = () => [...document.body.querySelectorAll('[role="dialog"] button')].filter((b) => b.textContent?.trim() === "지우기");

/** 저장 요청에 실린 답을 모은다. */
function savingClient(sent: ChecklistAnswers[]): ChecklistClient {
  const client = fakeClient();
  const save = client.saveChecklist;
  client.saveChecklist = async (row, answers, ...rest) => {
    sent.push(answers);
    return save(row, answers, ...rest);
  };
  return client;
}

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
    await click(button("있음"));
    await type(labelled("빌린 돈 1 어디서 빌렸나요?"), "신용보증재단");
    await click(button("+ 빌린 돈 추가"));
    expect(rowDeletes()).toHaveLength(2);
    await close();
    expect(dialog()).toBeNull();
    await click(document.body.querySelector("button[aria-haspopup]")!);
    expect(pressed("있음")).toBe("false");
    expect(rowDeletes()).toHaveLength(1);
    expect(labelled("빌린 돈 1 어디서 빌렸나요?").value).toBe("");
  });

  it("저장한 뒤 고치다 닫으면 저장한 답으로 돌아간다", async () => {
    await openBar("discard-after-save");
    await click(button("없음"));
    await click(button("저장"));
    await click(button("있음"));
    await click(button("닫기"));
    await click(document.body.querySelector("button[aria-haspopup]")!);
    expect(pressed("없음")).toBe("true");
    expect(pressed("있음")).toBe("false");
  });

  it("저장 응답 전에 닫아도 다시 열면 저장한 답이 보이고 알림은 없다", async () => {
    let finish: () => void = () => {};
    const client = fakeClient();
    const save = client.saveChecklist;
    client.saveChecklist = (...args) => new Promise((done) => (finish = () => done(save(...args))));
    await openBar("discard-slow-save", client);
    await click(button("없음"));
    await click(button("저장"));
    await click(button("닫기"));
    await act(async () => finish());
    await click(document.body.querySelector("button[aria-haspopup]")!);
    expect(pressed("없음")).toBe("true");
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
    await click(button("없음"));
    await click(button("저장"));
    await type(numberInputs()[0], "700");
    await type(labelled("아직 갚을 돈이 얼마나 남았나요?"), "3,000만원");
    expect(notice()).toBe("저장했습니다.");
    await click(button("있음"));
    expect(notice()).toBe("");
  });

  it("빨간 알림은 칸을 고쳐도 남고, 선택지를 고르면 줄만 지워지고 칸의 빨간 글은 남는다", async () => {
    await openBar("notice-error");
    await type(numberInputs()[0], "1500");
    await click(button("저장"));
    expect(notice()).toBe(FIX_RED);
    await type(numberInputs()[0], "1600");
    expect(notice()).toBe(FIX_RED);
    await click(button("저장"));
    await click(button("없음"));
    expect(notice()).toBe("");
    expect(dialog()!.textContent).toContain("0에서 1000 사이 숫자로 적어 주세요.");
  });
});

describe("정책자금 숫자 칸·「모름」", () => {
  it("숫자 아닌 글자를 바로 지우고 신용점수 최댓값(1000)의 자릿수(4자리)까지만 받는다", async () => {
    await openBar("digits");
    expect(numberInputs()).toHaveLength(1);
    expect(numberInputs()[0].getAttribute("aria-label")).toBe("대표님 신용점수가 몇 점인지 아세요?");
    expect(numberInputs()[0].className.split(/\s+/)).toContain("w-[104px]");
    await type(numberInputs()[0], "7a4,2");
    expect(numberInputs()[0].value).toBe("742");
    await type(numberInputs()[0], "1000");
    expect(numberInputs()[0].value).toBe("1000");
    await type(numberInputs()[0], "10000");
    expect(numberInputs()[0].value).toBe("1000");
  });

  it("「모름」을 켜면 숫자 칸이 비고 잠기며 저장하면 unknown, 끄면 다시 적을 수 있다", async () => {
    const sent: ChecklistAnswers[] = [];
    await openBar("score-unknown", savingClient(sent));
    await type(numberInputs()[0], "1500");
    await click(button("저장"));
    expect(dialog()!.textContent).toContain("0에서 1000 사이 숫자로 적어 주세요.");
    await click(unknownBox());
    expect(unknownBox().checked).toBe(true);
    expect(numberInputs()[0].value).toBe("");
    expect(numberInputs()[0].disabled).toBe(true);
    await click(button("저장"));
    expect(sent[sent.length - 1]?.values["credit.score"]).toBe("unknown");
    await click(unknownBox());
    expect(numberInputs()[0].disabled).toBe(false);
    await type(numberInputs()[0], "820");
    await click(button("저장"));
    expect(sent[sent.length - 1]?.values["credit.score"]).toBe(820);
  });
});

describe("정책자금 2판 — 머리 칸·밑줄 글 칸·빌린 돈 줄", () => {
  it("머리 칸은 사무장·성명·직책·연락처 넷이고(확인 날짜 없음) 저장하면 답에 함께 간다", async () => {
    const sent: ChecklistAnswers[] = [];
    await openBar("head", savingClient(sent));
    expect(dialog()!.querySelector('input[type="date"]')).toBeNull();
    expect(headInput("연락처").type).toBe("tel");
    expect(headInput("연락처").inputMode).toBe("tel");
    expect(headInput("사무장").inputMode).toBe("");
    await type(headInput("사무장"), "김사무");
    await type(headInput("성명"), "홍길동");
    await type(headInput("직책"), "대표");
    await type(headInput("연락처"), "010-1234-5678");
    await click(button("저장"));
    expect(sent[sent.length - 1]).toMatchObject({ version: "policy-fund-v2", staff: "김사무", contactName: "홍길동", position: "대표", phone: "010-1234-5678" });
    expect(sent[sent.length - 1]).not.toHaveProperty("checkedAt");
  });

  it("빌린 돈은 처음부터 빈 줄 하나가 펼쳐져 있고, 세 칸(누가·어디서·언제)에 흐린 예 글이 있다", async () => {
    await openBar("rows-blank");
    expect(rowDeletes()).toHaveLength(1);
    expect(labelled("빌린 돈 1 누구 이름으로 빌렸나요?").placeholder).toBe("예: 대표님, 회사");
    expect(labelled("빌린 돈 1 어디서 빌렸나요?").placeholder).toBe("예: 신용보증재단, ○○은행");
    expect(labelled("빌린 돈 1 언제 빌렸나요?").placeholder).toBe("예: 2023년 5월");
    expect(labelled("아직 갚을 돈이 얼마나 남았나요?").placeholder).toBe("예: 3,000만원");
    const fields = labelled("빌린 돈 1 누구 이름으로 빌렸나요?").closest('[role="group"]')!.parentElement!;
    expect(fields.className.split(/\s+/)).toEqual(expect.arrayContaining(["grid-cols-3", "max-[681px]:grid-cols-1"]));
  });

  it("하나뿐인 줄을 지우면 빈 줄 하나가 다시 생기고, 여러 줄이면 그 줄만 지운다", async () => {
    await openBar("rows-delete");
    await type(labelled("빌린 돈 1 누구 이름으로 빌렸나요?"), "대표님");
    await click(rowDeletes()[0]);
    expect(rowDeletes()).toHaveLength(1);
    expect(labelled("빌린 돈 1 누구 이름으로 빌렸나요?").value).toBe("");
    await click(button("+ 빌린 돈 추가"));
    await type(labelled("빌린 돈 2 누구 이름으로 빌렸나요?"), "회사");
    await click(rowDeletes()[0]);
    expect(rowDeletes()).toHaveLength(1);
    expect(labelled("빌린 돈 1 누구 이름으로 빌렸나요?").value).toBe("회사");
  });

  it("빈 줄은 버리고 적은 줄과 남은 돈 글을 그대로 저장한다 — 화면의 빈 줄은 저장 뒤에도 그대로다", async () => {
    const sent: ChecklistAnswers[] = [];
    await openBar("rows-save", savingClient(sent));
    await click(button("있음"));
    await click(button("+ 빌린 돈 추가"));
    await type(labelled("빌린 돈 2 누구 이름으로 빌렸나요?"), "대표님");
    await type(labelled("빌린 돈 2 어디서 빌렸나요?"), "신용보증재단");
    await type(labelled("빌린 돈 2 언제 빌렸나요?"), "2023년 5월");
    await click(button("+ 빌린 돈 추가"));
    await type(labelled("아직 갚을 돈이 얼마나 남았나요?"), "  3,000만원 ");
    await click(button("저장"));
    expect(sent[sent.length - 1]?.rows).toEqual({ loans: [{ who: "대표님", lender: "신용보증재단", borrowedAt: "2023년 5월" }] });
    expect(dialog()!.querySelectorAll('[aria-label$=" 지우기"]')).toHaveLength(3);
    expect(labelled("빌린 돈 2 누구 이름으로 빌렸나요?").value).toBe("대표님");
    expect(sent[sent.length - 1]?.values["loan.left"]).toBe("3,000만원");
    expect(sent[sent.length - 1]?.values["loan.has"]).toBe("yes");
  });

  it("글 칸은 40자까지만 받는다", async () => {
    await openBar("text-max");
    expect(labelled("아직 갚을 돈이 얼마나 남았나요?").maxLength).toBe(40);
    expect(labelled("빌린 돈 1 어디서 빌렸나요?").maxLength).toBe(40);
  });

  it("큰 창의 머리 칸은 네 칸 격자(좁으면 두 칸), 묶음 제목은 17px 글이다", async () => {
    await openBar("large-layout");
    const grid = headInput("사무장").parentElement!.parentElement!;
    expect(grid.className.split(/\s+/)).toEqual(expect.arrayContaining(["grid-cols-4", "max-[681px]:grid-cols-2"]));
    const title = [...dialog()!.querySelectorAll("h4")].map((h) => h.textContent);
    expect(title).toEqual(["정책자금 • 빌린 돈", "정책자금 • 못 갚은 돈 • 신용 • 세금"]);
    expect(dialog()!.querySelector("h4 > span")!.className.split(/\s+/)).toContain("text-wedly-page");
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
