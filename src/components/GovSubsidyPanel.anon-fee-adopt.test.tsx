// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SectionPanelProps, FeePublicViewV1 } from "@wedly/ui-shared";
import { createGovSubsidyPanel } from "./GovSubsidyPanel";

// 식별자(_id·사업자번호·연락처)가 없는 행에서 시작한 돈 칸·차수 저장이 저장 도중 식별자를 얻어도
// 대기자(ownerWaiters)·멈춘 돈 저장(pendingTierSaves)·계약 만들기(contractCreations) 범위가 함께 옮겨져
// 저장이 멈추지 않고 끝나며, 끝난 뒤 계약 만들기 기록도 제때 비워지는지 검증한다.

const fields = [
  { key: "계약금", label: "계약금", type: "number" },
  { key: "담당컨설턴트", label: "담당자", type: "text" },
];

function newlyCreatedOwner(entryId = "created-first", rawTiers?: unknown) {
  return {
    domain: "government-subsidy",
    entryId,
    domainLabel: "정부지원금",
    row: rawTiers === undefined ? {} : { 계약정보_차수: JSON.stringify(rawTiers) },
    feeView: {
      version: 1,
      mode: "standard",
      owner: { sourceTable: "PolicyFundEntry", entryId },
      targets: [],
    } as FeePublicViewV1,
  };
}

let root: Root;
let host: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => ({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: String(url).includes("fields") ? fields : {} }),
    })),
  );
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function editField(label: string, value: string) {
  const field = host.querySelector(`[title="${label}"]`)!.parentElement!;
  await act(async () => field.querySelector<HTMLElement>(".cursor-pointer")!.click());
  const input = field.querySelector<HTMLInputElement>("input");
  if (!input) throw new Error(`${label} 입력칸을 찾지 못했습니다`);
  input.value = value;
  await act(async () => input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
}

async function expectFieldLocked(label: string) {
  const field = host.querySelector(`[title="${label}"]`)!.parentElement!;
  const clicker = field.querySelector<HTMLElement>(".cursor-pointer");
  if (clicker) await act(async () => clicker.click());
  expect(field.querySelector("input")).toBeNull();
}

function setup() {
  const createQueue: Array<{ resolve: (id: string) => void; reject: (err: Error) => void }> = [];
  const create = vi.fn(
    () =>
      new Promise<string>((resolve, reject) => {
        createQueue.push({ resolve, reject });
      }),
  );
  const save = vi.fn<(...args: unknown[]) => Promise<void>>(async () => {});
  const onSaved = vi.fn();
  const captured: { meetings: { onSave: (json: string) => void } | null } = { meetings: null };
  const MeetingsTab = (props: { onSave: (json: string) => void }) => {
    captured.meetings = props;
    return null;
  };
  const Panel = createGovSubsidyPanel({
    editable: true,
    allowStructureEdit: false,
    allowNonAdminEdit: true,
    ownSource: "erp",
    commentsPath: (id) => `/comments/${id}`,
    contractFieldsPath: "/anon-fee-fields-contract",
    settlementFieldsPath: "/anon-fee-fields-settlement",
    refundFieldsPath: "/anon-fee-fields-refund",
    configPath: "/anon-fee-config",
    createContract: create,
    savePolicyField: save,
    filterPolicyRows: (rows) => rows,
  });
  const draw = async (
    primaryRow: Record<string, unknown>,
    rows: SectionPanelProps["rows"] = [],
    tab = "contract",
  ) => {
    const props = {
      rows,
      primaryRow,
      isAdmin: true,
      hideSubTabBar: true,
      subTab: tab,
      onSubTabChange: vi.fn(),
      onSaved,
      adapter: {
        api: { currentUser: async () => ({ name: "검사" }) },
        components: { MeetingsTab },
      } as unknown as SectionPanelProps["adapter"],
    };
    await act(async () => root.render(<Panel {...props} />));
  };
  return { create, createQueue, save, onSaved, captured, draw };
}

describe("식별자 없는 행의 돈 칸·차수 저장이 식별자를 얻었을 때 범위 옮기기", () => {
  it("새 계약 줄을 기다리는 사이 연락처를 얻어도 돈 칸 저장이 멈추지 않고 완료되며, 그 줄이 지워진 뒤에는 새 계약을 만든다", async () => {
    const t = setup();
    await t.draw({ "02상호명": "무명상사" });
    await editField("계약금", "200");
    expect(t.create).toHaveBeenCalledTimes(1);
    expect(t.save).not.toHaveBeenCalled();

    // 새 계약 줄 id 응답 도착 → awaitCreatedOwner 에서 rows 를 기다리는 상태
    await act(async () => t.createQueue[0].resolve("created-1"));
    expect(t.save).not.toHaveBeenCalled();

    // 기다리는 사이 같은 행이 연락처를 얻어 공유 범위로 옮겨 간다.
    const withPhone = { "02상호명": "무명상사", "04연락처": "010-1234-5678" };
    await t.draw(withPhone);
    await expectFieldLocked("계약금");

    // 이제 새로 만든 계약 줄이 rows 에 나타나면 돈 칸 저장이 이어서 실행된다.
    const createdRow = newlyCreatedOwner("created-1") as unknown as SectionPanelProps["rows"][number];
    await t.draw(withPhone, [createdRow]);
    expect(t.save).toHaveBeenCalledTimes(1);
    const [savedId, savedKey, savedRaw, savedOpts] = t.save.mock.calls[0];
    expect(savedId).toBe("created-1");
    expect(savedKey).toBe("계약정보_차수");
    const savedTier = JSON.parse(String(savedRaw))[0];
    expect(savedTier.계약금).toBe(200);
    expect(savedOpts).toMatchObject({
      feeEdit: {
        selection: { entryId: "created-1", containerKey: "계약정보_차수", fieldKey: "계약금" },
      },
    });

    // 저장 결과가 rows 에 반영되면 잠금도 풀리고, 옮긴 계약 만들기 기록도 비워져야 한다.
    const savedRow = {
      ...newlyCreatedOwner("created-1", [savedTier]),
      feeView: {
        version: 1,
        mode: "standard",
        owner: { sourceTable: "PolicyFundEntry", entryId: "created-1" },
        targets: [
          {
            scope: "gov-contract",
            target: { area: "contract", containerKey: "계약정보_차수", tierId: savedTier.id },
            status: "blocked",
            fields: {},
            edits: {
              계약금: {
                status: "ready",
                eventVersion: (savedOpts as { feeEdit: { requestId: string } }).feeEdit.requestId,
                lastRequestId: (savedOpts as { feeEdit: { requestId: string } }).feeEdit.requestId,
              },
            },
          },
        ],
      } as unknown as FeePublicViewV1,
    } as unknown as SectionPanelProps["rows"][number];
    await t.draw(withPhone, [savedRow]);

    // 이제 그 계약 줄이 지워진 뒤(rows=[]) 다음 저장을 하면, 지워진 created-1 에 이어 쓰지 않고 새 계약을 만든다.
    await t.draw(withPhone, [], "meetings");
    await act(async () => {
      t.captured.meetings!.onSave('[{"id":"m-after-delete"}]');
    });
    expect(t.create).toHaveBeenCalledTimes(2);
    await act(async () => t.createQueue[1].resolve("created-2"));
    const lastCall = t.save.mock.calls[t.save.mock.calls.length - 1];
    expect(lastCall?.slice(0, 2)).toEqual(["created-2", "_meetings"]);
  });

  it("계약 만들기 응답 전에 사업자번호를 얻어도 돈 칸 저장이 이어서 끝나고 안내 없이 멈추지 않는다", async () => {
    const t = setup();
    await t.draw({ "02상호명": "무명상사" });
    await editField("계약금", "350");
    expect(t.create).toHaveBeenCalledTimes(1);

    // 만들기 응답이 오기 전에 사업자번호를 얻는다.
    const withBiz = { "02상호명": "무명상사", "15사업자번호": "123-45-67890" };
    await t.draw(withBiz);
    await expectFieldLocked("계약금");

    await act(async () => t.createQueue[0].resolve("created-biz"));
    const createdRow = newlyCreatedOwner("created-biz") as unknown as SectionPanelProps["rows"][number];
    await t.draw(withBiz, [createdRow]);

    expect(t.save).toHaveBeenCalledTimes(1);
    expect(t.save.mock.calls[0][0]).toBe("created-biz");
    expect(JSON.parse(String(t.save.mock.calls[0][2]))[0].계약금).toBe(350);
  });

  it("연락처를 얻은 뒤에도 새 계약 줄이 20초 안에 나타나지 않으면 멈추지 않고 기한 만료 안내를 띄운다", async () => {
    const t = setup();
    await t.draw({ "02상호명": "무명상사" });
    vi.useFakeTimers();
    try {
      await editField("계약금", "200");
      await act(async () => t.createQueue[0].resolve("created-timeout"));

      const withPhone = { "02상호명": "무명상사", "04연락처": "010-2222-3333" };
      await t.draw(withPhone);
      await act(async () => vi.advanceTimersByTimeAsync(20_001));

      expect(t.save).not.toHaveBeenCalled();
      expect(host.querySelector('[role="alert"]')?.textContent).toContain("20초");
    } finally {
      vi.useRealTimers();
    }
  });

  it("식별자 없는 행에서 돈 칸 저장을 기다리다 다른 식별된 업체로 바뀌면 새 업체에 오류가 섞이지 않고 대기가 정리된다", async () => {
    const t = setup();
    await t.draw({ "02상호명": "무명A" });
    await editField("계약금", "200");
    await act(async () => t.createQueue[0].resolve("created-anon"));

    // 이름이 다른 별개 업체로 전환(옮기지 않음)
    const otherCompany = { _id: "other-company", "02상호명": "다른업체B" };
    await t.draw(otherCompany);

    // 다른 업체 화면에 무명A의 오류가 섞이지 않고, 무명A의 새 줄이 와도 저장하지 않는다.
    expect(host.querySelector('[role="alert"]')).toBeNull();
    const createdRow = newlyCreatedOwner("created-anon") as unknown as SectionPanelProps["rows"][number];
    await t.draw(otherCompany, [createdRow]);
    expect(t.save).not.toHaveBeenCalled();
  });

  it("식별자 없는 행의 일반 차수 저장도 저장 도중 연락처를 얻으면 새 범위에서 잠금을 유지하다가 반영 뒤 풀린다", async () => {
    const t = setup();
    await t.draw({ "02상호명": "무명일반" });
    await editField("담당자", "홍길동");
    expect(t.create).toHaveBeenCalledTimes(1);

    const withPhone = { "02상호명": "무명일반", "04연락처": "010-9999-0000" };
    await t.draw(withPhone);
    await expectFieldLocked("담당자");

    await act(async () => t.createQueue[0].resolve("created-plain"));
    expect(t.save).toHaveBeenCalledTimes(1);
    const [, , raw] = t.save.mock.calls[0];
    const savedTiers = JSON.parse(String(raw));
    await t.draw(withPhone, [newlyCreatedOwner("created-plain", savedTiers) as unknown as SectionPanelProps["rows"][number]]);

    // 관측 뒤 잠금이 풀려 다시 편집할 수 있어야 한다.
    await editField("담당자", "김철수");
    expect(t.save).toHaveBeenCalledTimes(2);
    expect(t.create).toHaveBeenCalledTimes(1);
  });
});
