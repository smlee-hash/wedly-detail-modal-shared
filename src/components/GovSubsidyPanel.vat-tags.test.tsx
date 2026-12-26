// @vitest-environment jsdom
// 42a7 — 앱이 알려 준 VAT 칸 표기(tierVatTags)는 그 차수 카드 탭(계약·정산·환불)에만 간다. 안 넣은 앱(하이브·일루아)은 그대로다.
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { SectionPanelProps } from "@wedly/ui-shared";
import { createGovSubsidyPanel, type GovSubsidyPanelConfig } from "./GovSubsidyPanel";

type Tags = Readonly<Record<string, string>>;
const seen = vi.hoisted(() => ({ tabs: [] as { storagePrefix?: string; vatTagByKey?: Readonly<Record<string, string>> }[] }));
vi.mock("./SettlementInfoTab", () => ({ default: (p: { storagePrefix?: string; vatTagByKey?: Readonly<Record<string, string>> }) => {
  seen.tabs.push({ storagePrefix: p.storagePrefix, vatTagByKey: p.vatTagByKey });
  return <div>차수 카드</div>;
} }));

afterEach(() => { vi.unstubAllGlobals(); seen.tabs.length = 0; });

const baseConfig: GovSubsidyPanelConfig = {
  editable: true, allowStructureEdit: false, ownSource: "erp", commentsPath: id => `/comments/${id}`,
  contractFieldsPath: "/fields-contract", settlementFieldsPath: "/fields-settlement", refundFieldsPath: "/fields-refund",
  configPath: "/config", filterPolicyRows: rows => rows.filter(row => row.domain === "government-subsidy"),
};
const policy = { domain: "government-subsidy", domainLabel: "정부지원금", entryId: "policy-1", row: {},
  feeView: { version: 1, mode: "legacy", owner: { sourceTable: "PolicyFundEntry", entryId: "policy-1" }, targets: [] } };
const props = { rows: [policy] as SectionPanelProps["rows"], primaryRow: { _id: "customer-anchor" }, isAdmin: true,
  adapter: { api: { currentUser: async () => ({ name: "검사" }) }, components: { MeetingsTab: () => null } } as unknown as SectionPanelProps["adapter"] };

async function tagsByTab(config: GovSubsidyPanelConfig) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ success: true, data: [], comments: [] }) })));
  const Panel = createGovSubsidyPanel(config);
  const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
  const out: Record<string, Tags | undefined> = {};
  try {
    for (const subTab of ["contract", "settlement", "refund"] as const) {
      seen.tabs.length = 0;
      await act(async () => root.render(<Panel {...props} hideSubTabBar subTab={subTab} onSubTabChange={() => {}} />));
      const last = seen.tabs[seen.tabs.length - 1];
      expect(last?.storagePrefix, `${subTab} 탭이 그려지지 않았다`).toBe(subTab);
      out[subTab] = last?.vatTagByKey;
    }
  } finally { await act(async () => root.unmount()); host.remove(); }
  return out;
}

it("탭마다 자기 VAT 칸 표기만 넘긴다", async () => {
  const contract = { "07계약금": "(VAT 제외)" as const };
  const settlement = { 성공보수: "(VAT 제외)" as const };
  const refund = { 환불금액: "(VAT 제외)" as const };
  const out = await tagsByTab({ ...baseConfig, tierVatTags: { contract, settlement, refund } });
  expect(out).toEqual({ contract, settlement, refund });
});

it("표기를 넣지 않은 앱(하이브·일루아)은 아무것도 넘기지 않는다", async () => {
  const out = await tagsByTab(baseConfig);
  expect(out).toEqual({ contract: undefined, settlement: undefined, refund: undefined });
});
