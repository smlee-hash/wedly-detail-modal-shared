// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SectionPanelProps } from "@wedly/ui-shared";
import { createGovSubsidyPanel } from "./GovSubsidyPanel";

// 새 업체를 등록하는 중에 사업자번호(조회 기준)가 바뀌어도, 방금 만든(또는 만드는 중인) 계약을 잃지 않는 시험.
// 10/15 사고: 연락처 저장 → 사업자번호 입력으로 조회 기준이 바뀌자 패널 범위가 갈라져,
// 진행 중이던 계약 만들기가 사라지고 다음 저장이 계약을 한 번 더 만들었다.

const fields = [
  { key: "계약금", label: "계약금", type: "number" },
  { key: "담당컨설턴트", label: "담당자", type: "text" },
];

let root: Root, host: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", vi.fn(async (url: string) => ({ ok: true, status: 200, json: async () => ({ success: true, data: String(url).includes("fields") ? fields : {} }) })));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function setup() {
  let resolveCreate!: (id: string) => void;
  let rejectCreate!: (reason: Error) => void;
  const create = vi.fn(() => new Promise<string>((resolve, reject) => { resolveCreate = resolve; rejectCreate = reject; }));
  const save = vi.fn<(...args: unknown[]) => Promise<void>>(async () => {});
  const captured: { meetings: { onSave: (json: string) => void } | null } = { meetings: null };
  const MeetingsTab = (props: { onSave: (json: string) => void }) => {
    captured.meetings = props;
    return null;
  };
  const Panel = createGovSubsidyPanel({
    editable: true, allowStructureEdit: false, allowNonAdminEdit: true, ownSource: "illua",
    commentsPath: (id) => `/comments/${id}`, contractFieldsPath: "/anchor-fields-contract",
    settlementFieldsPath: "/anchor-fields-settlement", refundFieldsPath: "/anchor-fields-refund",
    configPath: "/anchor-config", createContract: create, savePolicyField: save, filterPolicyRows: (rows) => rows,
  });
  const draw = async (tab: string, primaryRow: Record<string, unknown>) => {
    const props = {
      rows: [] as unknown as SectionPanelProps["rows"], primaryRow, isAdmin: true, hideSubTabBar: true, subTab: tab,
      onSubTabChange: vi.fn(), onSaved: vi.fn(),
      adapter: { api: { currentUser: async () => ({ name: "검사" }) }, components: { MeetingsTab } } as unknown as SectionPanelProps["adapter"],
    };
    await act(async () => root.render(<Panel {...props} />));
  };
  return { create, save, captured, draw, resolveCreate: (id: string) => resolveCreate(id), rejectCreate: (reason: Error) => rejectCreate(reason) };
}

async function editField(label: string, value: string) {
  const field = host.querySelector(`[title="${label}"]`)!.parentElement!;
  await act(async () => field.querySelector<HTMLElement>(".cursor-pointer")!.click());
  const input = field.querySelector<HTMLInputElement>("input")!;
  expect(input).toBeTruthy();
  input.value = value;
  await act(async () => input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
}

const NEW_COMPANY = { _id: "new-company", "02상호명": "테스트" };
const WITH_PHONE = { ...NEW_COMPANY, "04연락처": "010-0000-0000" };
const WITH_BIZNO = { ...WITH_PHONE, "15사업자번호": "123-45-67890" };

describe("조회 기준(연락처·사업자번호)이 바뀌어도 같은 회사의 첫 계약 만들기는 하나다", () => {
  it("계약을 만드는 중에 사업자번호가 입력돼도 다음 저장이 계약을 또 만들지 않는다", async () => {
    const t = setup();
    await t.draw("contract", WITH_PHONE);
    await editField("담당자", "첫 담당");
    expect(t.create).toHaveBeenCalledTimes(1);
    // 만드는 중에 사업자번호가 입력되어 조회 기준이 바뀐다.
    await t.draw("meetings", WITH_BIZNO);
    await act(async () => { t.captured.meetings!.onSave('[{"id":"m1"}]'); });
    expect(t.create).toHaveBeenCalledTimes(1);
    await act(async () => t.resolveCreate("created-one"));
    expect(t.create).toHaveBeenCalledTimes(1);
    expect(t.save.mock.calls.map((c) => c.slice(0, 2))).toEqual(expect.arrayContaining([
      ["created-one", "계약정보_차수"], ["created-one", "_meetings"],
    ]));
    expect(t.save.mock.calls.every((c) => c[0] === "created-one")).toBe(true);
  });

  it("방금 만든 계약이 아직 목록에 안 보이는 사이 조회 기준이 바뀌어도 그 계약에 이어 쓴다", async () => {
    const t = setup();
    await t.draw("meetings", NEW_COMPANY);
    await act(async () => { t.captured.meetings!.onSave('[{"id":"m1"}]'); });
    await act(async () => t.resolveCreate("created-one"));
    expect(t.create).toHaveBeenCalledTimes(1);
    // 조회 기준이 연락처 → 사업자번호로 바뀌고, 목록은 아직 새 줄을 보여 주지 못한다.
    await t.draw("meetings", WITH_PHONE);
    await t.draw("meetings", WITH_BIZNO);
    await act(async () => { t.captured.meetings!.onSave('[{"id":"m2"}]'); });
    expect(t.create).toHaveBeenCalledTimes(1);
    expect(t.save.mock.calls.map((c) => [c[0], c[1]])).toEqual([["created-one", "_meetings"], ["created-one", "_meetings"]]);
  });

  it("다른 회사(_id 가 다름)는 사업자번호가 같아도 따로 만든다 — 기존 구분 유지", async () => {
    const t = setup();
    await t.draw("meetings", { _id: "company-a", "15사업자번호": "123-45-67890" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"a"}]'); });
    await t.draw("meetings", { _id: "company-b", "15사업자번호": "123-45-67890" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"b"}]'); });
    expect(t.create).toHaveBeenCalledTimes(2);
  });

  it("_id 가 아직 없는 행은 예전처럼 사업자번호로 구분한다", async () => {
    const t = setup();
    await t.draw("meetings", { "15사업자번호": "111-11-11111" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"a"}]'); });
    await t.draw("meetings", { "15사업자번호": "222-22-22222" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"b"}]'); });
    expect(t.create).toHaveBeenCalledTimes(2);
  });

  it("_id·사업자번호가 없는 연락처 전용 행끼리는 연락처로 구분해 계약을 따로 만든다", async () => {
    const t = setup();
    await t.draw("meetings", { "02상호명": "A업체", "15사업자번호": "", "04연락처": "010-1111-1111" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"a"}]'); });
    await t.draw("meetings", { "02상호명": "B업체", "15사업자번호": "", "04연락처": "010-2222-2222" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"b"}]'); });
    expect(t.create).toHaveBeenCalledTimes(2);
  });

  it("같은 마운트에서 미식별→식별→미식별 행으로 바뀌면 이전 미식별 범위를 재사용하지 않는다", async () => {
    const t = setup();
    await t.draw("meetings", { "02상호명": "무명A" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"a"}]'); });
    await t.draw("meetings", { _id: "identified-x", "02상호명": "식별X" });
    await t.draw("meetings", { "02상호명": "무명B" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"b"}]'); });
    expect(t.create).toHaveBeenCalledTimes(2);
  });
});

// 식별자(_id·사업자번호·연락처)가 전혀 없는 행은 창 안에서만 쓰는 익명 범위로 계약 만들기를 나눈다.
// 개선 줄(NO.- 2026-12-06-2): 저장 도중 식별자를 얻어도 진행 중이던 계약 만들기를 잃지 않아야 한다.
// 이름만 보고 「다른 행으로 바뀜」을 가리면 같은 행의 상호명 수정(한글 조합 「삼」→「사마」 등)을 오판해 계약을 두 번 만든다(12/11 리뷰) —
// 식별자 없는 행은 한 창에 하나뿐이라(새 업체 등록 창) 이름이 바뀌어도 같은 범위를 쓴다.
describe("식별자 없는 행의 익명 계약 범위", () => {
  it("식별자 없는 행의 상호명을 앞부분이 아닌 꼴로 고쳐도(한글 조합 중) 계약을 한 번만 만든다", async () => {
    const t = setup();
    await t.draw("meetings", { "02상호명": "삼" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"a"}]'); });
    await t.draw("meetings", { "02상호명": "사마" });
    await t.draw("meetings", { "02상호명": "삼아" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"b"}]'); });
    expect(t.create).toHaveBeenCalledTimes(1);
    await act(async () => t.resolveCreate("created-one"));
    expect(t.save).toHaveBeenCalledTimes(2);
    expect(t.save.mock.calls.every((c) => c[0] === "created-one")).toBe(true);
  });

  it("상호명을 지웠다가 다른 이름으로 다시 써도 같은 창이면 계약을 한 번만 만든다", async () => {
    const t = setup();
    await t.draw("meetings", { "02상호명": "대한" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"a"}]'); });
    await t.draw("meetings", { "02상호명": "" });
    await t.draw("meetings", { "02상호명": "민국" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"b"}]'); });
    expect(t.create).toHaveBeenCalledTimes(1);
  });

  it("같은 행의 상호명을 이어서 입력하는 중에는 범위를 바꾸지 않는다", async () => {
    const t = setup();
    await t.draw("meetings", { "02상호명": "삼아" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"a"}]'); });
    await t.draw("meetings", { "02상호명": "삼아오토" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"b"}]'); });
    expect(t.create).toHaveBeenCalledTimes(1);
  });

  it("이름 칸이 비어 있던 행에 이름이 채워져도 같은 행으로 본다", async () => {
    const t = setup();
    await t.draw("meetings", {});
    await act(async () => { t.captured.meetings!.onSave('[{"id":"a"}]'); });
    await t.draw("meetings", { "02상호명": "새 업체" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"b"}]'); });
    expect(t.create).toHaveBeenCalledTimes(1);
  });

  it("저장 도중 식별자 없는 행이 연락처를 얻어도 진행 중인 계약 만들기에 이어 쓴다", async () => {
    const t = setup();
    await t.draw("contract", { "02상호명": "무명" });
    await editField("담당자", "첫 담당");
    expect(t.create).toHaveBeenCalledTimes(1);
    await t.draw("meetings", { "02상호명": "무명", "04연락처": "010-1111-1111" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"m1"}]'); });
    expect(t.create).toHaveBeenCalledTimes(1);
    await act(async () => t.resolveCreate("created-one"));
    expect(t.create).toHaveBeenCalledTimes(1);
    expect(t.save.mock.calls.map((c) => c.slice(0, 2))).toEqual(expect.arrayContaining([
      ["created-one", "계약정보_차수"], ["created-one", "_meetings"],
    ]));
    expect(t.save.mock.calls.every((c) => c[0] === "created-one")).toBe(true);
  });

  it("만들기가 끝난 뒤(목록엔 아직 안 보임) 식별자를 얻어도 같은 계약 줄에 이어 쓴다", async () => {
    const t = setup();
    await t.draw("meetings", { "02상호명": "무명" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"m1"}]'); });
    await act(async () => t.resolveCreate("created-one"));
    expect(t.create).toHaveBeenCalledTimes(1);
    await t.draw("meetings", { "02상호명": "무명", "15사업자번호": "123-45-67890" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"m2"}]'); });
    expect(t.create).toHaveBeenCalledTimes(1);
    expect(t.save.mock.calls.map((c) => [c[0], c[1]])).toEqual([["created-one", "_meetings"], ["created-one", "_meetings"]]);
  });

  it("옮겨 온 계약 만들기가 실패하면 새 범위에서도 다음 저장이 다시 만들어 본다", async () => {
    const t = setup();
    await t.draw("meetings", { "02상호명": "무명" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"m1"}]'); });
    await t.draw("meetings", { "02상호명": "무명", "04연락처": "010-1111-1111" });
    await act(async () => t.rejectCreate(new Error("만들기 실패")));
    await act(async () => { t.captured.meetings!.onSave('[{"id":"m2"}]'); });
    expect(t.create).toHaveBeenCalledTimes(2);
  });

  it("식별자 없는 행에서 이름이 다른 식별된 업체로 바뀌면 만들던 계약을 그 업체로 옮기지 않는다", async () => {
    const t = setup();
    await t.draw("meetings", { "02상호명": "무명A" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"a"}]'); });
    expect(t.create).toHaveBeenCalledTimes(1);
    await t.draw("meetings", { _id: "company-x", "02상호명": "업체X" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"x"}]'); });
    expect(t.create).toHaveBeenCalledTimes(2);
    await act(async () => t.resolveCreate("created-x"));
    expect(t.save.mock.calls.map((c) => c[0])).toEqual(["created-x"]);
  });

  it("식별자를 얻으면서 대표자명이 달라지면 같은 행으로 보지 않아 옮기지 않는다", async () => {
    const t = setup();
    await t.draw("meetings", { "02상호명": "무명", "02대표자명": "김갑" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"a"}]'); });
    await t.draw("meetings", { "02상호명": "무명", "02대표자명": "이을", "04연락처": "010-1111-1111" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"b"}]'); });
    expect(t.create).toHaveBeenCalledTimes(2);
  });

  it("식별자를 얻은 행에서 다시 식별자 없는 다른 행으로 바뀌면 옮겨 간 계약을 이어 쓰지 않는다", async () => {
    const t = setup();
    await t.draw("meetings", { "02상호명": "무명A" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"a"}]'); });
    await t.draw("meetings", { "02상호명": "무명A", "04연락처": "010-1111-1111" });
    await t.draw("meetings", { "02상호명": "무명B" });
    await act(async () => { t.captured.meetings!.onSave('[{"id":"b"}]'); });
    expect(t.create).toHaveBeenCalledTimes(2);
  });
});
