import { beforeEach, describe, expect, it, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createGovSubsidyPanel, type GovSubsidyPanelConfig } from "./GovSubsidyPanel";

// 정부지원금 패널 차수 합치기 시험 — 노션 「컨설턴트 앱 상세정보에 계약 1 / 계약 2 탭이 남아 있고 삭제되지 않는 오류」.
// 한 회사에 계약 줄이 여럿이면, 알약으로 나누지 않고 계약·정산·환불 차수를 한 목록으로 보여 준다.
// 실제 createGovSubsidyPanel 을 react-dom/server 로 한 번 그리고, 패널이 SettlementInfoTab 에 넘긴 prop 을 붙잡아
// rawValue(합친 차수)·onSave(줄마다 나눠 저장)·renderTierBadge(주인 줄 되돌리기)·rateRowForTier 를 직접 확인한다.
// (서버 렌더는 effect 를 돌리지 않는다. 이 시험이 보는 것은 렌더 중에 정해지는 값과 붙잡은 콜백뿐이다.)
(globalThis as { React?: unknown }).React = React;

const captured = vi.hoisted(() => ({
  settlement: [] as Array<Record<string, unknown>>,
}));

vi.mock("@wedly/ui-shared", () => ({
  HistoryPanel: () => null,
  timeAgo: () => "",
  COMMON_BASIC_FIELD_SPECS: [],
  useDetailLoadState: () => ({ rowsLoadFailed: false }),
  checkApiResult: (res: { ok: boolean }) => (res.ok ? "none" : "http"),
  makePersistError: (_bad: string, reason: string) => new Error(reason),
  failureReason: (bad: string) => `요청 실패(${bad})`,
}));

vi.mock("./SettlementInfoTab", () => ({
  default: (props: Record<string, unknown>) => {
    captured.settlement.push(props);
    return null;
  },
}));

type Rows = Parameters<GovSubsidyPanelConfig["filterPolicyRows"]>[0];
type Tier = Record<string, unknown>;

const savePolicyField = vi.fn<(id: string, key: string, value: string | number | boolean | null) => Promise<void>>(async () => {});
const createContract = vi.fn<(primary: Record<string, unknown>) => Promise<string>>(async () => "pol-new");
const renderTierBadge = vi.fn<NonNullable<GovSubsidyPanelConfig["renderTierBadge"]>>(() => null);

const policyOnly = (rs: Rows) => rs.filter((r) => r.entryId.startsWith("pol-")) as Rows;
const rowsWith = (spec: Record<string, Record<string, unknown>>) =>
  Object.entries(spec).map(([entryId, row]) => ({ entryId, domain: "policy-fund", row })) as unknown as Rows;

function makeConfig(over: Partial<GovSubsidyPanelConfig> = {}): GovSubsidyPanelConfig {
  return {
    editable: true,
    allowStructureEdit: false,
    allowNonAdminEdit: true,
    ownSource: "illua",
    commentsPath: (id: string) => `/api/comments/${id}`,
    contractFieldsPath: "/api/contract-fields",
    refundFieldsPath: "/api/refund-fields",
    settlementFieldsPath: "/api/settlement-fields",
    configPath: "/api/config",
    savePolicyField,
    createContract,
    renderTierBadge,
    filterPolicyRows: policyOnly,
    ...over,
  };
}

const PRIMARY_ROW = { _id: "co-1", "15사업자번호": "123-45-67890" };

function renderTab(rs: Rows, prefix: "contract" | "settlement" | "refund", config = makeConfig(), primaryRow: Record<string, unknown> = PRIMARY_ROW) {
  captured.settlement.length = 0;
  const Panel = createGovSubsidyPanel(config) as unknown as React.ComponentType<Record<string, unknown>>;
  const onSaved = vi.fn();
  const html = renderToStaticMarkup(
    React.createElement(Panel, {
      rows: rs,
      primaryRow,
      isAdmin: true,
      onSaved,
      adapter: { api: { currentUser: async () => ({ name: "테스터" }) }, components: {} },
      subTab: prefix,
      onSubTabChange: () => {},
      hideSubTabBar: true,
    }),
  );
  const tab = captured.settlement.find((p) => p.storagePrefix === prefix);
  expect(tab, `${prefix} 탭이 그려져야 한다`).toBeTruthy();
  return { html, onSaved, tab: tab! };
}

const rawTiers = (tab: Record<string, unknown>): Tier[] => JSON.parse(String(tab.rawValue)) as Tier[];
const T1 = "tier-1-1785375545739-nsnm"; // 줄 1 의 차수
const T2 = "tier-1-1785375999999-zzzz"; // 줄 2 의 차수(더 나중에 만들어짐)

beforeEach(() => {
  vi.clearAllMocks();
});

describe("차수 합치기 — 알약 없이 한 목록", () => {
  it("계약 줄 2개 중 줄 2가 비어 있으면 합친 목록에는 줄 1 의 차수 1개뿐이다(빈 「계약 2」 카드가 없다)", () => {
    const rs = rowsWith({
      "pol-1": { 계약정보_차수: [{ id: T1, "07계약금": 1000000, 담당컨설턴트: "우수하" }] },
      "pol-2": { 계약정보_차수: [] },
    });
    const { html, tab } = renderTab(rs, "contract");
    const tiers = rawTiers(tab);
    expect(tiers).toHaveLength(1);
    expect(tiers[0]).toMatchObject({ "07계약금": 1000000, 담당컨설턴트: "우수하" });
    expect(String(tiers[0].id)).toBe(`gm0~${T1}`);
    expect(html).not.toContain("계약 2");
    expect(html).not.toContain("+ 추가");
  });

  it("두 줄에 차수가 있으면 오래된 것부터 한 목록으로 합쳐 각자 주인 줄 번호가 id 에 박힌다", () => {
    const rs = rowsWith({
      "pol-1": { 정산정보: [{ id: T2, 금액: 2 }] },
      "pol-2": { 정산정보: [{ id: T1, 금액: 1 }] },
    });
    const tiers = rawTiers(renderTab(rs, "settlement").tab);
    expect(tiers.map((t) => t.id)).toEqual([`gm1~${T1}`, `gm0~${T2}`]);
  });

  it("뱃지는 합친 id 의 주인 줄과 원래 차수 id 로 돌려 부른다 — 자리 번호로 찾지 않는다", () => {
    const rs = rowsWith({
      "pol-1": { 환불정보_차수: [{ id: T2 }] },
      "pol-2": { 환불정보_차수: [{ id: T1 }] },
    });
    const { tab } = renderTab(rs, "refund");
    const badge = tab.renderTierBadge as (i: number, tid: string, dup?: boolean) => unknown;
    badge(0, `gm1~${T1}`, false);
    expect(renderTierBadge).toHaveBeenLastCalledWith({ entryId: "pol-2", kind: "refund", index: 0, tierId: T1, tierIdDuplicated: false });
    badge(1, `gm0~${T2}`, true);
    expect(renderTierBadge).toHaveBeenLastCalledWith({ entryId: "pol-1", kind: "refund", index: 1, tierId: T2, tierIdDuplicated: true });
  });

  it("수수료 비율을 읽는 줄은 그 차수의 주인 줄이다", () => {
    const rs = rowsWith({
      "pol-1": { 계약정보_차수: [{ id: T1 }], "07계약금": 100 },
      "pol-2": { 계약정보_차수: [{ id: T2 }], "07계약금": 999 },
    });
    const { tab } = renderTab(rs, "contract");
    const fn = tab.rateRowForTier as (t: Tier) => Record<string, unknown> | null;
    expect(fn({ id: `gm1~${T2}` })?.["07계약금"]).toBe(999);
    expect(fn({ id: `gm0~${T1}` })?.["07계약금"]).toBe(100);
    expect(fn({ id: "아무거나" })).toBeNull();
  });

  it("주인 줄에 비율 칸이 비어 있어도 상세를 연 다른 계약 줄의 값을 빌려 오지 않는다(돈 — 갈래 전체 리뷰)", () => {
    const pol1 = { _id: "pol-1", 정산정보: [{ id: T1 }], "07계약금": 10000000, "13컨설턴트수수료": 2000000 };
    const rs = [
      ...rowsWith({ "pol-1": pol1, "pol-2": { 정산정보: [{ id: T2 }], "07계약금": 5000000 } }),
      { entryId: "tax-1", domain: "tax-amendment", row: { "27주소지": "서울" } },
    ] as unknown as Rows;
    // 컨설턴트 앱은 누른 계약 줄을 그대로 primaryRow 로 넘긴다.
    const fn = renderTab(rs, "settlement", makeConfig(), pol1).tab.rateRowForTier as (t: Tier) => Record<string, unknown> | null;
    const second = fn({ id: `gm1~${T2}` });
    expect(second?.["07계약금"]).toBe(5000000);
    expect(second?.["13컨설턴트수수료"]).toBeUndefined();
    // 회사 공통 바탕(경정청구 줄)은 그대로 깔린다 — 조건 수식이 읽는 칸이다.
    expect(second?.["27주소지"]).toBe("서울");
    expect(fn({ id: `gm0~${T1}` })?.["13컨설턴트수수료"]).toBe(2000000);
  });

  it("아직 저장 안 한 첫 차수·새 차수(대표 줄 몫)도 상세를 연 다른 계약 줄의 값을 빌려 오지 않는다(돈 — 갈래 전체 재리뷰)", () => {
    const pol2 = { _id: "pol-2", "07계약금": 10000000, "13컨설턴트수수료": 2000000, 목록칸: "표에만" };
    const rs = [
      ...rowsWith({ "pol-1": { "07계약금": 5000000 }, "pol-2": { "07계약금": 10000000, "13컨설턴트수수료": 2000000 } }),
      { entryId: "tax-1", domain: "tax-amendment", row: { "27주소지": "서울" } },
    ] as unknown as Rows;
    const row = renderTab(rs, "settlement", makeConfig(), pol2).tab.row as Record<string, unknown>;
    expect(row["07계약금"]).toBe(5000000);
    expect(row["13컨설턴트수수료"]).toBeUndefined();
    // 계약 줄에 없는 목록 전용 칸과 회사 공통 칸은 조건 수식이 읽으므로 남긴다.
    expect(row["목록칸"]).toBe("표에만");
    expect(row["27주소지"]).toBe("서울");
  });
});

describe("차수 합치기 — 저장은 원래 줄로 되돌린다", () => {
  const rs = () =>
    rowsWith({
      "pol-1": { 계약정보_차수: [{ id: T1, 금액: 1 }] },
      "pol-2": { 계약정보_차수: [{ id: T2, 금액: 2 }] },
    });
  const save = async (r: Rows, nextTiers: Tier[]) => {
    const { tab, onSaved } = renderTab(r, "contract");
    await (tab.onSave as (json: string) => void | Promise<void>)(JSON.stringify(nextTiers));
    // onSaveTiersFor 는 비동기 저장을 기다리지 않고 돌려준다 — 마이크로태스크를 비운다.
    await new Promise((resolve) => setTimeout(resolve, 0));
    return { onSaved };
  };

  it("한 줄의 값만 고치면 그 줄만 저장하고 원래 차수 id 를 되돌린다", async () => {
    const tiers = rawTiers(renderTab(rs(), "contract").tab);
    const edited = tiers.map((t) => (String(t.id).startsWith("gm1~") ? { ...t, 금액: 22 } : t));
    const { onSaved } = await save(rs(), edited);
    expect(savePolicyField).toHaveBeenCalledTimes(1);
    expect(savePolicyField).toHaveBeenCalledWith("pol-2", "계약정보_차수", JSON.stringify([{ id: T2, 금액: 22 }]));
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("마지막 차수를 지우면 그 줄은 빈 배열로 저장돼 실제로 사라진다(다른 줄은 건드리지 않는다)", async () => {
    const tiers = rawTiers(renderTab(rs(), "contract").tab);
    await save(rs(), tiers.filter((t) => !String(t.id).startsWith("gm0~")));
    expect(savePolicyField).toHaveBeenCalledTimes(1);
    expect(savePolicyField).toHaveBeenCalledWith("pol-1", "계약정보_차수", "[]");
  });

  it("새로 추가한 차수(합친 id 아님)는 대표 줄(첫 줄)에 저장된다", async () => {
    const tiers = rawTiers(renderTab(rs(), "contract").tab);
    await save(rs(), [...tiers, { id: "tier-new-1", 금액: 3 }]);
    expect(savePolicyField).toHaveBeenCalledTimes(1);
    expect(savePolicyField).toHaveBeenCalledWith("pol-1", "계약정보_차수", JSON.stringify([{ id: T1, 금액: 1 }, { id: "tier-new-1", 금액: 3 }]));
  });

  it("화면이 칸 정의에 없는 키를 떨구고 빈 칸을 채워 돌려줘도 손대지 않은 줄은 저장하지 않는다(P1-1)", async () => {
    const r = rowsWith({
      "pol-1": { 계약정보_차수: [{ id: T1, 금액: "1", 매출VAT포함: 1100000, ERP칸: "값" }] },
      "pol-2": { 계약정보_차수: [{ id: T2, 금액: 2 }] },
    });
    // 화면 부품(parseTiers)처럼 — 칸 정의(금액·메모)에 없는 키를 떨구고 빈 칸을 채워 돌려준다.
    const asScreen = (t: Tier): Tier => ({ id: t.id, label: "1차 정산", 금액: t.금액 == null ? null : Number(t.금액), 메모: "" });
    const tiers = rawTiers(renderTab(r, "contract").tab).map(asScreen);
    const edited = tiers.map((t) => (String(t.id).startsWith("gm1~") ? { ...t, 금액: 22 } : t));
    await save(r, edited);
    expect(savePolicyField).toHaveBeenCalledTimes(1);
    expect(savePolicyField.mock.calls[0][0]).toBe("pol-2");
  });

  it("옛 공용 부품이 떨구는 기록 키(_fsk_)가 있는 줄도 손대지 않았으면 저장하지 않는다(2회차 리뷰)", async () => {
    const r = rowsWith({
      "pol-1": { 계약정보_차수: [{ id: T1, 금액: 1, _fsk_수수료: "kept", _cf_수수료: "2026-12-01" }] },
      "pol-2": { 계약정보_차수: [{ id: T2, 금액: 2 }] },
    });
    // 일루아 공용 부품(0.31.4)처럼 — _fsk_·_cf_ 를 떨구고 돌려준다.
    const asOldScreen = (t: Tier): Tier => ({ id: t.id, label: "1차 정산", 금액: t.금액 });
    const tiers = rawTiers(renderTab(r, "contract").tab).map(asOldScreen);
    const edited = tiers.map((t) => (String(t.id).startsWith("gm1~") ? { ...t, 금액: 22 } : t));
    await save(r, edited);
    expect(savePolicyField).toHaveBeenCalledTimes(1);
    expect(savePolicyField.mock.calls[0][0]).toBe("pol-2");
  });

  it("수동값(_ovr_)을 지우면 그 줄은 바뀐 것으로 저장된다", async () => {
    const r = rowsWith({
      "pol-1": { 계약정보_차수: [{ id: T1, 금액: 1, _ovr_금액: 5 }] },
      "pol-2": { 계약정보_차수: [{ id: T2, 금액: 2 }] },
    });
    const tiers = rawTiers(renderTab(r, "contract").tab);
    const cleared = tiers.map((t) => (String(t.id).startsWith("gm0~") ? { id: t.id, 금액: 1 } : t));
    await save(r, cleared);
    expect(savePolicyField).toHaveBeenCalledTimes(1);
    expect(savePolicyField).toHaveBeenCalledWith("pol-1", "계약정보_차수", JSON.stringify([{ id: T1, 금액: 1 }]));
  });

  it("저장 뒤 다시 읽기가 오기 전에 값을 원래대로 되돌려도 되돌린 값을 저장한다(관문 리뷰 — 되돌림 저장 누락)", async () => {
    const r = rowsWith({ "pol-1": { 계약정보_차수: [{ id: T1, 금액: 100 }] } });
    const { tab } = renderTab(r, "contract");
    const onSave = tab.onSave as (json: string, prev?: string) => void | Promise<void>;
    const tiers = rawTiers(tab);
    const v200 = JSON.stringify(tiers.map((t) => ({ ...t, 금액: 200 })));
    await onSave(v200, JSON.stringify(tiers));
    await new Promise((resolve) => setTimeout(resolve, 0));
    // 다시 읽기 전 — rows 는 아직 100 이다. 사용자가 오타를 알아채고 100 으로 되돌린다.
    await onSave(JSON.stringify(tiers.map((t) => ({ ...t, 금액: 100 }))), v200);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(savePolicyField).toHaveBeenCalledTimes(2);
    expect(savePolicyField.mock.calls[0]).toEqual(["pol-1", "계약정보_차수", JSON.stringify([{ id: T1, 금액: 200 }])]);
    expect(savePolicyField.mock.calls[1]).toEqual(["pol-1", "계약정보_차수", JSON.stringify([{ id: T1, 금액: 100 }])]);
  });

  it("앞 저장이 응답을 기다리는 동안 되돌린 값도 저장하고, 앞 저장이 끝난 뒤에 보낸다(4회차 리뷰 — 저장 중 되돌림 누락)", async () => {
    let finishFirst: () => void = () => {};
    savePolicyField.mockImplementationOnce(() => new Promise<void>((resolve) => { finishFirst = resolve; }));
    const r = rowsWith({ "pol-1": { 계약정보_차수: [{ id: T1, 금액: 100 }] } });
    const { tab } = renderTab(r, "contract");
    const onSave = tab.onSave as (json: string, prev?: string) => void | Promise<void>;
    const tiers = rawTiers(tab);
    const v100 = JSON.stringify(tiers);
    const v200 = JSON.stringify(tiers.map((t) => ({ ...t, 금액: 200 })));
    const first = onSave(v200, v100);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const second = onSave(v100, v200);
    await new Promise((resolve) => setTimeout(resolve, 0));
    // 앞 저장이 끝나기 전에는 되돌림을 보내지 않는다 — 늦게 도착한 앞 저장이 되돌림을 덮지 않게.
    expect(savePolicyField).toHaveBeenCalledTimes(1);
    finishFirst();
    await Promise.all([first, second]);
    expect(savePolicyField).toHaveBeenCalledTimes(2);
    expect(savePolicyField.mock.calls[1]).toEqual(["pol-1", "계약정보_차수", JSON.stringify([{ id: T1, 금액: 100 }])]);
  });

  it("화면이 넘긴 「바뀌기 전 목록」과 같은 줄은 저장하지 않는다 — 앞서 다른 값을 저장했어도 옛 값으로 덮지 않는다(4회차 리뷰)", async () => {
    const r = rowsWith({
      "pol-1": { 계약정보_차수: [{ id: T1, 금액: 100 }] },
      "pol-2": { 계약정보_차수: [{ id: T2, 금액: 2 }] },
    });
    const { tab } = renderTab(r, "contract");
    const onSave = tab.onSave as (json: string, prev?: string) => void | Promise<void>;
    const tiers = rawTiers(tab);
    const pol1To200 = tiers.map((t) => (String(t.id).startsWith("gm0~") ? { ...t, 금액: 200 } : t));
    await onSave(JSON.stringify(pol1To200), JSON.stringify(tiers));
    // 하위 탭을 다시 열어 화면이 다시 읽기 전의 옛 값(줄 1 = 100)을 보여 주는 상태에서 줄 2 만 고친다.
    const pol2Edited = tiers.map((t) => (String(t.id).startsWith("gm1~") ? { ...t, 금액: 9 } : t));
    await onSave(JSON.stringify(pol2Edited), JSON.stringify(tiers));
    expect(savePolicyField).toHaveBeenCalledTimes(2);
    expect(savePolicyField.mock.calls[0]).toEqual(["pol-1", "계약정보_차수", JSON.stringify([{ id: T1, 금액: 200 }])]);
    expect(savePolicyField.mock.calls[1]).toEqual(["pol-2", "계약정보_차수", JSON.stringify([{ id: T2, 금액: 9 }])]);
  });

  it("차수를 한 번도 저장하지 않은 줄에서 화면이 띄운 빈 1차를 지우면 `[]` 를 저장한다(4회차 리뷰 P2)", async () => {
    const r = rowsWith({ "pol-1": {} });
    const { tab } = renderTab(r, "contract");
    expect(tab.rawValue).toBeNull();
    const onSave = tab.onSave as (json: string, prev?: string) => void | Promise<void>;
    await onSave("[]", JSON.stringify([{ id: "tier-1-0" }]));
    expect(savePolicyField).toHaveBeenCalledWith("pol-1", "계약정보_차수", "[]");
  });

  it("저장에 실패한 뒤 원래 값으로 되돌리면 되돌린 값을 보낸다(화면 기준 — 서버 값을 짐작하지 않는다)", async () => {
    savePolicyField.mockImplementationOnce(async () => {
      throw new Error("서버 오류");
    });
    const r = rowsWith({ "pol-1": { 계약정보_차수: [{ id: T1, 금액: 100 }] } });
    const { tab } = renderTab(r, "contract");
    const onSave = tab.onSave as (json: string, prev?: string) => void | Promise<void>;
    const tiers = rawTiers(tab);
    const v100 = JSON.stringify(tiers);
    const v200 = JSON.stringify(tiers.map((t) => ({ ...t, 금액: 200 })));
    await onSave(v200, v100);
    await onSave(v100, v200);
    expect(savePolicyField).toHaveBeenCalledTimes(2);
    expect(savePolicyField.mock.calls[1]).toEqual(["pol-1", "계약정보_차수", JSON.stringify([{ id: T1, 금액: 100 }])]);
  });

  it("저장에 실패한 뒤 같은 값으로 다시 시도하면 실제로 다시 보낸다(갈래 전체 리뷰 — 오류 안내만 지워지던 것)", async () => {
    savePolicyField.mockImplementationOnce(async () => {
      throw new Error("서버 오류");
    });
    const r = rowsWith({
      "pol-1": { 계약정보_차수: [{ id: T1, 금액: 100 }] },
      "pol-2": { 계약정보_차수: [{ id: T2, 금액: 2 }] },
    });
    const { tab } = renderTab(r, "contract");
    const onSave = tab.onSave as (json: string, prev?: string) => void | Promise<void>;
    const tiers = rawTiers(tab);
    const v200 = JSON.stringify(tiers.map((t) => (String(t.id).startsWith("gm0~") ? { ...t, 금액: 200 } : t)));
    await onSave(v200, JSON.stringify(tiers));
    // 화면에는 200 이 남아 있다 — 칸을 눌렀다 나오면 바뀌기 전 목록도 200 으로 온다.
    await onSave(v200, v200);
    expect(savePolicyField.mock.calls).toEqual([
      ["pol-1", "계약정보_차수", JSON.stringify([{ id: T1, 금액: 200 }])],
      ["pol-1", "계약정보_차수", JSON.stringify([{ id: T1, 금액: 200 }])],
    ]);
    // 다시 보내 성공했으면 그다음부터는 바뀐 것이 없으니 보내지 않는다.
    await onSave(v200, v200);
    expect(savePolicyField).toHaveBeenCalledTimes(2);
  });

  it("바뀐 것이 없으면 아무 줄도 저장하지 않는다", async () => {
    const tiers = rawTiers(renderTab(rs(), "contract").tab);
    const { onSaved } = await save(rs(), tiers);
    expect(savePolicyField).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("한 줄이 저장에 실패해도 이미 써진 줄은 화면에 반영하도록 다시 읽는다(onSaved)", async () => {
    savePolicyField.mockImplementation(async (id) => {
      if (id === "pol-2") throw new Error("서버 오류");
    });
    const tiers = rawTiers(renderTab(rs(), "contract").tab);
    const edited = tiers.map((t) => ({ ...t, 금액: 9 }));
    const { onSaved } = await save(rs(), edited);
    expect(savePolicyField).toHaveBeenCalledTimes(2);
    expect(onSaved).toHaveBeenCalledTimes(1);
    savePolicyField.mockImplementation(async () => {});
  });

  it("계약 줄이 아직 없으면 예전 길로 간다 — 첫 저장 때 줄을 만들고 합친 id 를 쓰지 않는다", async () => {
    const empty = rowsWith({});
    const { tab } = renderTab(empty, "contract");
    // 저장된 값이 아예 없으면 null — 정산 탭이 「처음 쓰는 회사」로 빈 1차 칸을 띄운다(빈 목록 `[]` 아님).
    expect(tab.rawValue ?? null).toBeNull();
    await (tab.onSave as (json: string) => void | Promise<void>)(JSON.stringify([{ id: "tier-new-1", 금액: 5 }]));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(createContract).toHaveBeenCalledTimes(1);
    expect(savePolicyField).toHaveBeenCalledWith("pol-new", "계약정보_차수", JSON.stringify([{ id: "tier-new-1", 금액: 5 }]));
  });

  it("계약 줄은 있는데 어느 줄에도 값이 없으면 null(처음 쓰는 회사), 지운 뒤의 분명한 `[]` 는 빈 목록 그대로다", () => {
    const fresh = renderTab(rowsWith({ "pol-1": {}, "pol-2": { 계약정보_차수: "  " } }), "contract");
    expect(fresh.tab.rawValue ?? null).toBeNull();

    const cleared = renderTab(rowsWith({ "pol-1": { 계약정보_차수: [] }, "pol-2": {} }), "contract");
    expect(rawTiers(cleared.tab)).toEqual([]);
  });

  it("환불은 한 번도 저장하지 않았으면 빈 1차 카드 없이 빈 목록이다 — ERP 환불정보 「0개 차수」와 같다", async () => {
    // 계약·정산은 ERP 도 첫 입력 칸을 띄우므로 null 그대로, 환불만 빈 목록이다.
    const rs = rowsWith({ "pol-1": { 환불정보_차수: null }, "pol-2": { 환불정보_차수: "  " } });
    expect(renderTab(rs, "contract").tab.rawValue ?? null).toBeNull();
    expect(renderTab(rs, "settlement").tab.rawValue ?? null).toBeNull();
    expect(rawTiers(renderTab(rowsWith({}), "refund").tab)).toEqual([]);

    const { tab } = renderTab(rs, "refund");
    expect(rawTiers(tab)).toEqual([]);
    // 「+ 1차 환불 추가」로 만든 첫 환불은 대표 줄에만 저장된다.
    await (tab.onSave as (json: string, previousJson?: string) => void | Promise<void>)(JSON.stringify([{ id: "tier-new-1", 환불금액: 5 }]), "[]");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(savePolicyField.mock.calls).toEqual([["pol-1", "환불정보_차수", JSON.stringify([{ id: "tier-new-1", 환불금액: 5 }])]]);
  });
});
