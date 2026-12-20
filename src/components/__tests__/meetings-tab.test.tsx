// @vitest-environment jsdom
// 미팅정보 탭 — 손대지 않은 카드는 「● 변경됨」이 아니고 저장에도 들어가지 않는다.
// (저장된 방문이 없으면 화면용 빈 1차 카드를 자동으로 채우는데, 이것이 변경됨으로 보이던 결함)
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MeetingsTab from "../MeetingsTab";

const DIRTY = "● 변경됨";
const CLEAN = "변경 사항 없음";

describe("MeetingsTab — 변경됨 표시와 저장 대상", () => {
  let container: HTMLDivElement;
  let root: Root;
  let onSave: ReturnType<typeof vi.fn>;

  async function render(rawValue: unknown, extra: Partial<React.ComponentProps<typeof MeetingsTab>> = {}) {
    await act(async () => {
      root.render(<MeetingsTab rawValue={rawValue} onSave={onSave} {...extra} />);
    });
  }
  const buttons = () => [...container.querySelectorAll<HTMLButtonElement>("button")];
  const buttonByText = (text: string) => buttons().find((b) => b.textContent?.trim() === text);
  const dirtyBadges = () => [...container.querySelectorAll("span")].filter((s) => s.textContent?.trim() === DIRTY);
  const saveButtons = () => buttons().filter((b) => /^\d+차 방문 저장$/.test(b.textContent?.trim() ?? ""));
  const cleanButtons = () => buttons().filter((b) => b.textContent?.trim() === CLEAN);
  const datetimeInputs = () => [...container.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]')];
  const memoAreas = () => [...container.querySelectorAll<HTMLTextAreaElement>("textarea")];
  const cardCount = () => datetimeInputs().length;

  async function click(target: Element | null | undefined) {
    if (!target) throw new Error("Missing actual UI target");
    await act(async () => { target.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  }
  async function typeDatetime(idx: number, value: string) {
    const el = datetimeInputs()[idx];
    if (!el) throw new Error("Missing datetime input");
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    await act(async () => { setter?.call(el, value); el.dispatchEvent(new Event("input", { bubbles: true })); });
  }
  async function typeMemo(idx: number, value: string) {
    const el = memoAreas()[idx];
    if (!el) throw new Error("Missing memo textarea");
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
    await act(async () => { setter?.call(el, value); el.dispatchEvent(new Event("input", { bubbles: true })); });
  }
  const savedPayload = () => JSON.parse(onSave.mock.calls[onSave.mock.calls.length - 1][0] as string);

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    onSave = vi.fn();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  describe("저장된 방문이 없을 때(열자마자 자동으로 채운 빈 1차 카드)", () => {
    for (const [label, raw] of [["null", null], ["빈 문자열", ""], ["빈 배열 글자", "[]"], ["undefined", undefined]] as const) {
      it(`rawValue 가 ${label} 이면 「● 변경됨」이 없고 「변경 사항 없음」이며 저장 단추가 막힌다`, async () => {
        await render(raw);
        expect(cardCount()).toBe(1);
        expect(dirtyBadges()).toHaveLength(0);
        expect(container.textContent).not.toContain(DIRTY);
        expect(saveButtons()).toHaveLength(0);
        const clean = cleanButtons();
        expect(clean).toHaveLength(1);
        expect(clean[0].disabled).toBe(true);
        expect(onSave).not.toHaveBeenCalled();
      });
    }

    it("방문 일시를 입력하면 「● 변경됨」이 뜨고 저장 단추가 살아난다", async () => {
      await render(null);
      await typeDatetime(0, "2026-12-22T10:00");
      expect(dirtyBadges()).toHaveLength(1);
      expect(saveButtons()).toHaveLength(1);
      expect(saveButtons()[0].disabled).toBe(false);
      expect(cleanButtons()).toHaveLength(0);
    });

    it("메모만 입력해도 변경됨이다", async () => {
      await render(null);
      await typeMemo(0, "방문 안건");
      expect(dirtyBadges()).toHaveLength(1);
    });

    it("입력했다가 다시 지우면 변경됨이 사라진다", async () => {
      await render(null);
      await typeMemo(0, "방문 안건");
      expect(dirtyBadges()).toHaveLength(1);
      await typeMemo(0, "");
      expect(dirtyBadges()).toHaveLength(0);
      expect(cleanButtons()).toHaveLength(1);
    });

    it("저장하면 입력한 카드만 담아 onSave 를 부른다", async () => {
      await render(null);
      await typeDatetime(0, "2026-12-22T10:00");
      await typeMemo(0, "방문 안건");
      await click(buttonByText("1차 방문 저장"));
      expect(onSave).toHaveBeenCalledTimes(1);
      expect(savedPayload()).toEqual([{ datetime: "2026-12-22T10:00", memo: "방문 안건", assignee: "" }]);
      // 저장 뒤에는 변경됨이 아니다
      expect(dirtyBadges()).toHaveLength(0);
      expect(container.textContent).toContain("✓ 저장됨");
    });

    it("「+ 방문 추가」 뒤 손대지 않은 2차 카드는 변경됨이 아니다", async () => {
      await render(null);
      await typeDatetime(0, "2026-12-22T10:00");
      await click(buttonByText("+ 방문 추가 (2차 방문)"));
      expect(cardCount()).toBe(2);
      // 변경됨 배지는 값을 넣은 1차 하나뿐
      expect(dirtyBadges()).toHaveLength(1);
      expect(saveButtons()).toHaveLength(1);
      expect(cleanButtons()).toHaveLength(1);
    });

    it("1차를 입력해 저장해도 손대지 않은 빈 2차는 저장 배열에 들어가지 않는다", async () => {
      await render(null);
      await click(buttonByText("+ 방문 추가 (2차 방문)"));
      expect(cardCount()).toBe(2);
      // 둘 다 손대지 않았으니 변경됨 없음
      expect(dirtyBadges()).toHaveLength(0);
      await typeDatetime(0, "2026-12-22T10:00");
      await click(buttonByText("1차 방문 저장"));
      expect(onSave).toHaveBeenCalledTimes(1);
      expect(savedPayload()).toEqual([{ datetime: "2026-12-22T10:00", memo: "", assignee: "" }]);
      // 저장 안 된 빈 카드가 화면에 남아 자리가 어긋나지 않는다
      expect(cardCount()).toBe(1);
      expect(dirtyBadges()).toHaveLength(0);
    });

    it("값을 넣은 2차 카드는 같이 저장된다", async () => {
      await render(null);
      await click(buttonByText("+ 방문 추가 (2차 방문)"));
      await typeDatetime(0, "2026-12-22T10:00");
      await typeDatetime(1, "2026-12-29T14:00");
      expect(dirtyBadges()).toHaveLength(2);
      await click(buttonByText("2차 방문 저장"));
      expect(savedPayload()).toEqual([
        { datetime: "2026-12-22T10:00", memo: "", assignee: "" },
        { datetime: "2026-12-29T14:00", memo: "", assignee: "" },
      ]);
      expect(cardCount()).toBe(2);
      expect(dirtyBadges()).toHaveLength(0);
    });
  });

  describe("저장된 방문이 있을 때", () => {
    const ONE = JSON.stringify([{ datetime: "2026-12-22T10:00", memo: "안건", assignee: "김팀장" }]);
    const ONE_NO_EXTRAS = JSON.stringify([{ datetime: "2026-12-22T10:00" }]);

    it("열었을 때 변경됨이 없다", async () => {
      await render(ONE);
      expect(cardCount()).toBe(1);
      expect(dirtyBadges()).toHaveLength(0);
      expect(cleanButtons()).toHaveLength(1);
      expect(cleanButtons()[0].disabled).toBe(true);
    });

    it("저장된 방문을 고치면 변경됨이고, 저장하면 고친 내용으로 부른다", async () => {
      await render(ONE);
      await typeMemo(0, "안건 수정");
      expect(dirtyBadges()).toHaveLength(1);
      await click(buttonByText("1차 방문 저장"));
      expect(savedPayload()).toEqual([{ datetime: "2026-12-22T10:00", memo: "안건 수정", assignee: "김팀장" }]);
      expect(dirtyBadges()).toHaveLength(0);
    });

    it("메모·담당자가 없는 저장본에 입력했다 지워도 거짓 변경됨이 남지 않는다", async () => {
      await render(ONE_NO_EXTRAS);
      expect(dirtyBadges()).toHaveLength(0);
      await typeMemo(0, "임시");
      expect(dirtyBadges()).toHaveLength(1);
      await typeMemo(0, "");
      expect(dirtyBadges()).toHaveLength(0);
      expect(cleanButtons()).toHaveLength(1);
    });

    it("「+ 방문 추가」로 만든 손대지 않은 2차는 변경됨이 아니고, 1차를 고쳐 저장해도 저장되지 않는다", async () => {
      await render(ONE);
      await click(buttonByText("+ 방문 추가 (2차 방문)"));
      expect(cardCount()).toBe(2);
      expect(dirtyBadges()).toHaveLength(0);
      await typeMemo(0, "안건 수정");
      expect(dirtyBadges()).toHaveLength(1);
      await click(buttonByText("1차 방문 저장"));
      expect(savedPayload()).toEqual([{ datetime: "2026-12-22T10:00", memo: "안건 수정", assignee: "김팀장" }]);
      expect(cardCount()).toBe(1);
    });

    it("저장된 방문을 지우면(삭제 확인) 남은 저장된 방문만 저장된다", async () => {
      const TWO = JSON.stringify([
        { datetime: "2026-12-22T10:00", memo: "", assignee: "" },
        { datetime: "2026-12-29T14:00", memo: "", assignee: "" },
      ]);
      await render(TWO);
      await click(buttonByText("+ 방문 추가 (3차 방문)"));
      expect(cardCount()).toBe(3);
      const deleteButtons = buttons().filter((b) => b.textContent?.trim() === "삭제");
      await click(deleteButtons[0]);
      // 확인 창의 「삭제」 단추
      const dialog = container.querySelector('[role="dialog"]');
      expect(dialog?.textContent).toContain("1차 방문 일정 삭제");
      await click([...dialog!.querySelectorAll("button")].find((b) => b.textContent?.trim() === "삭제"));
      expect(onSave).toHaveBeenCalledTimes(1);
      // 1차를 지웠으므로 저장된 2차만 남고, 손대지 않은 새 3차는 저장되지 않는다
      expect(savedPayload()).toEqual([{ datetime: "2026-12-29T14:00", memo: "", assignee: "" }]);
      expect(dirtyBadges()).toHaveLength(0);
    });

    it("저장된 하나뿐인 방문을 지우면 빈 배열을 저장하고 빈 1차 카드가 다시 보이되 변경됨은 아니다", async () => {
      await render(ONE);
      await click(buttons().find((b) => b.textContent?.trim() === "삭제"));
      const dialog = container.querySelector('[role="dialog"]');
      await click([...dialog!.querySelectorAll("button")].find((b) => b.textContent?.trim() === "삭제"));
      expect(savedPayload()).toEqual([]);
      expect(cardCount()).toBe(1);
      expect(dirtyBadges()).toHaveLength(0);
      expect(cleanButtons()).toHaveLength(1);
    });
  });

  it("읽기 전용이면 변경됨·저장 단추를 아예 그리지 않는다(그대로)", async () => {
    await render(null, { readOnly: true });
    expect(container.textContent).not.toContain(DIRTY);
    expect(cleanButtons()).toHaveLength(0);
    expect(saveButtons()).toHaveLength(0);
  });
});
