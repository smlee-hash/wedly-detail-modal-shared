// @vitest-environment jsdom
// 개선 4327b6a9:
// 1) 정부지원금 정산정보 탭을 열 때 칸·설정을 불러오는 동안 「컬럼이 없습니다」와 기본 카드 이름(정책자금 총액 등) 대신 불러오는 중 표시를 보인다.
// 2) 회사 통합 카드(GovSubsidyPanel) 계약정보 차수 카드에 「계약금(VAT 포함)」(계약금×1.1, 읽기 전용·저장 안 함)을 보인다.
import React, { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FieldDef, ScoreCardDef, TierData } from "@wedly/ui-shared";
import SettlementInfoTab from "./SettlementInfoTab";
import { createGovSubsidyPanel } from "./GovSubsidyPanel";

const DEFAULT_CARDS: ScoreCardDef[] = [
  { id: "policy", label: "정책자금 총액", color: "gray", formula: { plus: ["정책자금총액"], minus: [] } },
  { id: "success", label: "성공보수 총액", color: "blue", formula: { plus: ["성공보수총액"], minus: [] } },
];
const SAVED_CARDS: ScoreCardDef[] = [
  { id: "real-1", label: "실제 저장 합계 카드", color: "green", formula: { plus: ["성공보수"], minus: [] } },
];
const SETTLEMENT_FIELDS: FieldDef[] = [
  { key: "성공보수", label: "성공보수", type: "number" },
];
const CONTRACT_FIELDS: FieldDef[] = [
  { key: "계약일", label: "계약일", type: "date" },
  { key: "계약금", label: "계약금(공급가·부가세 제외)", type: "number" },
  { key: "계약담당자", label: "계약 담당자", type: "text" },
];

type JsonResp = { ok: boolean; json: () => Promise<unknown> };
const okJson = (data: unknown): JsonResp => ({ ok: true, json: async () => ({ success: true, data }) });

let root: Root;
let host: HTMLDivElement;
let seq = 0;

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

describe("정산정보 탭 초기 로딩 표시", () => {
  it("칸과 카드 설정을 불러오는 동안 「컬럼이 없습니다」와 기본 카드 이름(정책자금 총액 등)을 보이지 않고 불러오는 중 표시를 보인다", async () => {
    const id = ++seq;
    let resolveFields!: (v: JsonResp) => void;
    let resolveConfig!: (v: JsonResp) => void;
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      if (String(url).includes("fields")) return new Promise<JsonResp>((r) => { resolveFields = r; });
      return new Promise<JsonResp>((r) => { resolveConfig = r; });
    }));

    const tier: TierData = { id: "t1", label: "1차 정산", 성공보수: 500_000 };
    const props = {
      rawValue: JSON.stringify([tier]),
      onSave: vi.fn(),
      storagePrefix: "settlement",
      fieldsApiPath: `/loading-fields-${id}`,
      configApiPath: `/loading-config-${id}`,
      ratioBaseKey: "07계약금",
      ratioFeeKey: "13컨설턴트수수료",
      ratioBaseLabel: "계약금",
      ratioFeeLabel: "컨설턴트 수수료",
      defaultScoreCards: DEFAULT_CARDS,
      subSections: [{ id: "sec1", label: "세부영역1" }],
      readOnly: false,
    } as ComponentProps<typeof SettlementInfoTab>;

    await act(async () => { root.render(<SettlementInfoTab {...props} />); });

    // 불러오는 중에는 빈 컬럼 안내와 기본 카드 제목(정책자금 총액 등)이 보이지 않아야 한다.
    expect(host.textContent).not.toContain("컬럼이 없습니다");
    expect(host.textContent).not.toContain("정책자금 총액");
    expect(host.textContent).not.toContain("성공보수 총액");
    expect(host.textContent).toContain("불러오는 중");

    // 설정만 먼저 오고 칸이 아직 오는 중이어도 빈 컬럼 안내는 뜨지 않는다.
    await act(async () => {
      resolveConfig(okJson({ settlementCards: SAVED_CARDS }));
      await new Promise((r) => setTimeout(r, 5));
    });
    expect(host.textContent).not.toContain("컬럼이 없습니다");
    expect(host.textContent).not.toContain("정책자금 총액");

    // 칸까지 모두 도착하면 실제 저장된 합계 카드와 칸이 보인다.
    await act(async () => {
      resolveFields(okJson(SETTLEMENT_FIELDS));
      await new Promise((r) => setTimeout(r, 5));
    });
    expect(host.textContent).toContain("실제 저장 합계 카드");
    expect(host.textContent).toContain("500,000");
    expect(host.textContent).not.toContain("정책자금 총액");
    expect(host.textContent).not.toContain("컬럼이 없습니다");
  });

  it("칸 목록 응답이 실제로 빈 배열([])일 때만 「컬럼이 없습니다」를 보인다", async () => {
    const id = ++seq;
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      String(url).includes("fields") ? okJson([]) : okJson({ settlementCards: [] })));

    const props = {
      rawValue: JSON.stringify([{ id: "t1", label: "1차 정산" }]),
      onSave: vi.fn(),
      storagePrefix: "settlement",
      fieldsApiPath: `/empty-fields-${id}`,
      configApiPath: `/empty-config-${id}`,
      ratioBaseKey: "07계약금",
      ratioFeeKey: "13컨설턴트수수료",
      ratioBaseLabel: "계약금",
      ratioFeeLabel: "컨설턴트 수수료",
      defaultScoreCards: DEFAULT_CARDS,
    } as ComponentProps<typeof SettlementInfoTab>;

    await act(async () => {
      root.render(<SettlementInfoTab {...props} />);
      await new Promise((r) => setTimeout(r, 15));
    });
    expect(host.textContent).toContain("컬럼이 없습니다");
    expect(host.textContent).not.toContain("칸을 불러오는 중");
  });

  it("칸 불러오기가 실패하면 「컬럼이 없습니다」 대신 실패 안내를 보인다", async () => {
    const id = ++seq;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (String(url).includes("fields")) return { ok: false, json: async () => ({ success: false }) };
      return okJson({});
    }));

    const props = {
      rawValue: JSON.stringify([{ id: "t1", label: "1차 정산" }]),
      onSave: vi.fn(),
      storagePrefix: "settlement",
      fieldsApiPath: `/fail-fields-${id}`,
      configApiPath: `/fail-config-${id}`,
      ratioBaseKey: "07계약금",
      ratioFeeKey: "13컨설턴트수수료",
      ratioBaseLabel: "계약금",
      ratioFeeLabel: "컨설턴트 수수료",
      defaultScoreCards: DEFAULT_CARDS,
    } as ComponentProps<typeof SettlementInfoTab>;

    await act(async () => {
      root.render(<SettlementInfoTab {...props} />);
      await new Promise((r) => setTimeout(r, 15));
    });
    expect(host.textContent).not.toContain("컬럼이 없습니다");
    expect(host.textContent).toContain("불러오지 못했습니다");
  });
});

describe("회사 통합 카드(GovSubsidyPanel) 계약정보 — 계약금(VAT 포함) 표시", () => {
  it("계약정보 차수 카드에 계약금 × 1.1 이 읽기 전용으로 보이고, 계약금을 수정하면 저장 값에는 포함되지 않으며 화면은 즉시 갱신된다", async () => {
    const id = ++seq;
    const savePolicyField = vi.fn<(...args: unknown[]) => Promise<void>>(async () => {});
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const s = String(url);
      if (s.includes("/contract-fields")) return okJson(CONTRACT_FIELDS);
      if (s.includes("/config")) return okJson({ contractRowLayout: [2, 1] });
      return okJson([]);
    }));

    const Panel = createGovSubsidyPanel({
      editable: true,
      allowStructureEdit: false,
      allowNonAdminEdit: true,
      ownSource: "erp",
      commentsPath: (eid) => `/comments/${eid}`,
      contractFieldsPath: `/contract-fields-${id}`,
      refundFieldsPath: `/refund-fields-${id}`,
      settlementFieldsPath: `/settlement-fields-${id}`,
      configPath: `/config-${id}`,
      savePolicyField,
      filterPolicyRows: (rows) => rows,
    });

    const row = {
      _id: "e1",
      "01업체명": "광동제약상사",
      계약정보_차수: JSON.stringify([{ id: "c1", label: "1차 계약", 계약일: "2026-10-01", 계약금: 1_000_000, 계약담당자: "홍길동" }]),
    };

    await act(async () => {
      root.render(
        <Panel
          rows={[{ domain: "government-subsidy", domainLabel: "정부지원금", entryId: "e1", row }]}
          primaryRow={row}
          adapter={{ components: {}, api: { currentUser: async () => null } } as never}
          isAdmin={false}
          subTab="contract"
          hideSubTabBar
          onSubTabChange={vi.fn()}
        />,
      );
      await new Promise((r) => setTimeout(r, 20));
    });

    // 1) 계약금(VAT 포함) 칸이 계약금 바로 뒤에 보이고 1,100,000원으로 표시된다.
    const vatTitle = host.querySelector<HTMLElement>('[title^="계약금(VAT 포함)"]');
    if (!vatTitle) throw new Error("계약금(VAT 포함) 칸이 없습니다");
    const vatBox = vatTitle.parentElement!;
    expect(vatBox.textContent).toContain("1,100,000원");

    // 2) 읽기 전용이라 눌러도 입력칸이 열리지 않는다.
    const vatDisplay = vatBox.querySelector<HTMLElement>("span");
    await act(async () => { vatDisplay?.click(); });
    expect(vatBox.querySelector("input")).toBeNull();
    expect(savePolicyField).not.toHaveBeenCalled();

    // 3) 계약금을 2,000,000으로 고치면 계약금(VAT 포함)이 2,200,000원으로 갱신되고 저장 JSON에는 _계약금VAT포함이 없다.
    const contractTitle = host.querySelector<HTMLElement>('[title="계약금(공급가·부가세 제외)"]');
    if (!contractTitle) throw new Error("계약금 칸이 없습니다");
    const contractBox = contractTitle.parentElement!;
    const clickable = contractBox.querySelector<HTMLElement>("div.cursor-pointer");
    if (!clickable) throw new Error("계약금 편집 영역이 없습니다");
    await act(async () => { clickable.click(); });
    const numInput = contractBox.querySelector<HTMLInputElement>("input");
    if (!numInput) throw new Error("계약금 입력칸이 열리지 않았습니다");
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(numInput, "2000000");
      numInput.dispatchEvent(new Event("input", { bubbles: true }));
      numInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(vatBox.textContent).toContain("2,200,000원");
    expect(savePolicyField).toHaveBeenCalledTimes(1);
    const savedJson = String(savePolicyField.mock.calls[0][2]);
    expect(savedJson).not.toContain("_계약금VAT포함");
    expect(savedJson).not.toContain("VAT 포함");
    expect(savedJson).not.toContain("부가세 포함");
    const savedTiers = JSON.parse(savedJson) as Array<Record<string, unknown>>;
    expect(savedTiers[0]["계약금"]).toBe(2_000_000);
  });

  it("정산정보·환불정보 탭이나 showContractVatIncluded 가 꺼진 경우에는 계약금(VAT 포함)을 덧붙이지 않는다", async () => {
    const id = ++seq;
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      String(url).includes("fields") ? okJson(CONTRACT_FIELDS) : okJson({})));

    const props = {
      rawValue: JSON.stringify([{ id: "c1", label: "1차", 계약금: 1_000_000 }]),
      onSave: vi.fn(),
      storagePrefix: "contract",
      fieldsApiPath: `/no-vat-fields-${id}`,
      configApiPath: `/no-vat-config-${id}`,
      ratioBaseKey: "07계약금",
      ratioFeeKey: "13컨설턴트수수료",
      ratioBaseLabel: "계약금",
      ratioFeeLabel: "컨설턴트 수수료",
      defaultScoreCards: [],
      hideSummaryCards: true,
    } as ComponentProps<typeof SettlementInfoTab>;

    await act(async () => {
      root.render(<SettlementInfoTab {...props} />);
      await new Promise((r) => setTimeout(r, 15));
    });

    expect(host.querySelector('[title^="계약금(VAT 포함)"]')).toBeNull();
  });
});
