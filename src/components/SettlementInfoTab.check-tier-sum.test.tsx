// @vitest-environment jsdom
// 노션 40f7 4회차 — 서버가 정산 기준표로 판정해 「확인 필요」로 비운 차수(_fs_<칸> + _fsr_<칸>)가 섞여도
// 합계 카드는 그 차수만 빼고 계산된 차수를 더한다. 조건 충돌 같은 설정 막힘은 blocked-summary 시험이 지킨다(종전처럼 '-').
// 이름·금액은 시험용 가짜 값이다.
import React, { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FieldDef, ScoreCardDef, TierData } from "@wedly/ui-shared";
import SettlementInfoTab from "./SettlementInfoTab";

const CONSULTANT = "[컨설턴트]_수수료";
const WEDLY = "[위들리]_수수료";
const HIVE = "[하이브]_계약금_수수료";
const CONFLICT = "검사_충돌_수수료";
const TABLE = "검사_기준표_수수료";
const literal = (value: number) => [{ op: "+" as const, unit: "number" as const, value }];
const formula = (key: string, label: string) =>
  ({ key, label, type: "formula", formula: [{ op: "+", unit: "number", value: 999_999 }] }) as FieldDef;
const fields: FieldDef[] = [
  { key: "계약금", label: "계약금", type: "number" },
  formula(CONSULTANT, "[컨설턴트] 계약금 수수료"),
  formula(WEDLY, "[위들리] 계약금 수수료"),
  formula(HIVE, "[하이브] 계약금 수수료"),
  { key: "kind", label: "조건", type: "text" },
  { key: CONFLICT, label: "검사 충돌 수수료", type: "formula", conditional: { match: "all", rules: [
    { leftKey: "kind", op: "eq", right: { kind: "text", value: "conflict" }, formula: literal(100_000) },
    { leftKey: "kind", op: "eq", right: { kind: "text", value: "conflict" }, formula: literal(200_000) },
    { leftKey: "kind", op: "eq", right: { kind: "text", value: "normal" }, formula: literal(50_000) },
  ] } },
  // 정산 기준표 칸 — 조건 칸이 비면 화면이 스스로 「확인 필요」로 막는다(빈 차수는 늘 여기에 걸린다).
  { key: TABLE, label: "검사 기준표 수수료", type: "formula", conditional: { match: "exactlyOne", rules: [
    { basisRow: 1, gid: "row1", clauses: [{ leftKey: "kind", op: "eq", right: { kind: "text", value: "normal" } }], formula: literal(70_000) },
  ] } } as FieldDef,
];
const cards: ScoreCardDef[] = [
  { id: "contract-amount", label: "계약금 총액", color: "gray", formula: { plus: ["계약금"], minus: [] } },
  { id: "contract-fee-consultant", label: "[컨설턴트] 계약금 수수료", color: "yellow", formula: { plus: [CONSULTANT], minus: [] } },
  { id: "contract-fee-wedly", label: "[위들리] 계약금 수수료", color: "blue", formula: { plus: [WEDLY], minus: [] } },
  { id: "contract-fee-hive", label: "[하이브] 계약금 수수료", color: "green", formula: { plus: [HIVE], minus: [] } },
  { id: "net", label: "검사 계약금 순액", color: "gray", formula: { plus: ["계약금"], minus: [CONSULTANT] } },
  { id: "mixed-a", label: "검사 혼합 앞", color: "gray", formula: { plus: [CONSULTANT, CONFLICT], minus: [] } },
  { id: "mixed-b", label: "검사 혼합 뒤", color: "gray", formula: { plus: [CONFLICT], minus: [CONSULTANT] } },
  { id: "table", label: "검사 기준표", color: "gray", formula: { plus: [TABLE], minus: [] } },
];
const AT = "2026-12-14T00:00:00.000Z";
const checkTier = (id: string, label: string, 계약금: number): TierData => ({
  id, label, 계약금,
  [`_fs_${CONSULTANT}`]: AT, [`_fsr_${CONSULTANT}`]: "담당 컨설턴트 확인 필요",
  [`_fs_${WEDLY}`]: AT, [`_fsr_${WEDLY}`]: "담당 컨설턴트 확인 필요",
  [`_fs_${HIVE}`]: AT, [`_fsr_${HIVE}`]: "담당 컨설턴트 확인 필요",
});
const doneTier = (id: string, label: string, 계약금: number): TierData => ({
  id, label, 계약금,
  [CONSULTANT]: 600_000, [`_fs_${CONSULTANT}`]: AT,
  [WEDLY]: 560_000, [`_fs_${WEDLY}`]: AT,
  [HIVE]: 840_000, [`_fs_${HIVE}`]: AT,
});

describe("확인 필요 차수가 섞인 합계 카드", () => {
  let root: Root, host: HTMLDivElement;
  beforeEach(() => {
    host = document.createElement("div"); document.body.append(host); root = createRoot(host);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  });
  afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

  let n = 0;
  async function render(rows: TierData[], extra: Partial<ComponentProps<typeof SettlementInfoTab>> = {}) {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ({ ok: true, json: async () => ({ success: true, data: String(url).includes("fields") ? fields : { contractCards: cards } }) })));
    const props = { rawValue: JSON.stringify(rows), onSave: vi.fn(), storagePrefix: "contract", fieldsApiPath: `/cts-fields-${++n}`, configApiPath: `/cts-config-${n}`, defaultScoreCards: cards, readOnly: true, ...extra } as ComponentProps<typeof SettlementInfoTab>;
    await act(async () => { root.render(<SettlementInfoTab {...props} />); await new Promise((resolve) => setTimeout(resolve, 15)); });
  }
  const cardOf = (label: string) => {
    const card = [...host.querySelectorAll("p")].find((node) => node.textContent === label)?.parentElement;
    if (!card) throw new Error(`${label} 합계 카드가 없습니다`);
    return card;
  };
  const totalOf = (label: string) => cardOf(label).children[1]?.textContent?.replace(/\s/g, "");
  const noteOf = (label: string) => cardOf(label).children[2]?.textContent ?? null;

  it("1차가 확인 필요여도 세 수수료 카드는 계산된 2차 값을 보이고 몇 차수를 뺐는지 알린다", async () => {
    await render([checkTier("a", "1차", 1_000_000), doneTier("b", "2차", 2_000_000)]);
    expect(totalOf("[컨설턴트] 계약금 수수료")).toBe("600,000원");
    expect(totalOf("[위들리] 계약금 수수료")).toBe("560,000원");
    expect(totalOf("[하이브] 계약금 수수료")).toBe("840,000원");
    for (const label of ["[컨설턴트] 계약금 수수료", "[위들리] 계약금 수수료", "[하이브] 계약금 수수료"]) {
      expect(noteOf(label)).toBe("확인 필요 차수 1개 제외");
    }
  });

  it("막히지 않은 칸만 쓰는 계약금 총액은 모든 차수를 더하고 제외 안내가 없다", async () => {
    await render([checkTier("a", "1차", 1_000_000), doneTier("b", "2차", 2_000_000)]);
    expect(totalOf("계약금 총액")).toBe("3,000,000원");
    expect(noteOf("계약금 총액")).toBeNull();
  });

  it("막힌 칸과 다른 칸을 함께 쓰는 카드는 확인 필요 차수를 차수째 뺀다(1차 계약금도 빼서 순액을 부풀리지 않는다)", async () => {
    await render([checkTier("a", "1차", 1_000_000), doneTier("b", "2차", 2_000_000)]);
    expect(totalOf("검사 계약금 순액")).toBe("1,400,000원");
    expect(noteOf("검사 계약금 순액")).toBe("확인 필요 차수 1개 제외");
  });

  it("모든 차수가 확인 필요면 '-'와 뺀 차수 수를 보인다", async () => {
    await render([checkTier("a", "1차", 1_000_000), checkTier("b", "2차", 2_000_000)]);
    expect(totalOf("[컨설턴트] 계약금 수수료")).toBe("-");
    expect(noteOf("[컨설턴트] 계약금 수수료")).toBe("확인 필요 차수 2개 제외");
    expect(totalOf("계약금 총액")).toBe("3,000,000원");
  });

  it("같은 차수의 다른 칸이 조건 충돌이면 그 차수를 빼지 않고 카드를 막는다(칸 순서 무관)", async () => {
    await render([{ ...checkTier("a", "1차", 1_000_000), kind: "conflict" }, { ...doneTier("b", "2차", 2_000_000), kind: "normal" }]);
    for (const label of ["검사 혼합 앞", "검사 혼합 뒤"]) {
      expect(totalOf(label)).toBe("-");
      expect(noteOf(label)).toBeNull();
    }
    expect(totalOf("[컨설턴트] 계약금 수수료")).toBe("600,000원");
  });

  it("확인 필요 차수를 빼고 남은 차수에 값이 없으면 가짜 0원 대신 '-'", async () => {
    const emptyTier: TierData = { id: "b", label: "2차", 계약금: null, [`_fs_${CONSULTANT}`]: AT, [`_fs_${WEDLY}`]: AT, [`_fs_${HIVE}`]: AT };
    await render([checkTier("a", "1차", 1_000_000), emptyTier]);
    expect(totalOf("검사 계약금 순액")).toBe("-");
    expect(noteOf("검사 계약금 순액")).toBe("확인 필요 차수 1개 제외");
    expect(totalOf("[컨설턴트] 계약금 수수료")).toBe("-");
    expect(totalOf("계약금 총액")).toBe("1,000,000원");
  });

  // 노션 40f7 9회차(이아영 2026-12-30 답 3번) — 모든 칸이 빈 카드는 차수로 세지 않는다.
  //   저장한 계약이 없는 회사의 첫 칸 초안은 「0개 차수」인데 카드마다 「확인 필요 차수 1개 제외」가 붙었다.
  it("저장한 차수가 없는 회사의 첫 칸 초안은 확인 필요 차수로 세지 않는다", async () => {
    await render([], { ensureFirstTier: true });
    expect(host.textContent).toContain("0개 차수");
    expect(totalOf("검사 기준표")).toBe("-");
    for (const { label } of cards) expect(noteOf(label)).toBeNull();
  });

  it("저장한 1차가 비어 확인 필요면 종전처럼 뺀 차수로 알린다", async () => {
    await render([{ id: "a", label: "1차", 계약금: 1_000_000 }], { ensureFirstTier: true });
    expect(host.textContent).toContain("1개 차수");
    expect(totalOf("검사 기준표")).toBe("-");
    expect(noteOf("검사 기준표")).toBe("확인 필요 차수 1개 제외");
  });

  it("저장돼 있어도 모든 칸이 빈 차수는 차수 수와 뺀 차수 수에 넣지 않는다", async () => {
    await render([{ id: "a", label: "1차", 계약금: "", _fr_계약금: AT } as unknown as TierData], { ensureFirstTier: true });
    expect(host.textContent).toContain("0개 차수");
    for (const { label } of cards) expect(noteOf(label)).toBeNull();

    await render([{ id: "a", label: "1차", kind: "normal", 계약금: 1_000_000 }, { id: "b", label: "2차" }]);
    expect(host.textContent).toContain("1개 차수");
    expect(totalOf("검사 기준표")).toBe("70,000원");
    expect(noteOf("검사 기준표")).toBeNull();
  });

  it("칸 목록을 불러오는 중이거나 못 불러오면 저장된 차수를 0개로 보이지 않는다", async () => {
    const rows = JSON.stringify([{ id: "a", label: "1차", 계약금: 1_000_000 }]);
    const mountWith = async (fieldsReply: () => Promise<unknown>) => {
      vi.stubGlobal("fetch", vi.fn(async (url: string) => String(url).includes("fields")
        ? fieldsReply()
        : { ok: true, json: async () => ({ success: true, data: { contractCards: cards } }) }));
      const props = { rawValue: rows, onSave: vi.fn(), storagePrefix: "contract", fieldsApiPath: `/cts-fields-${++n}`, configApiPath: `/cts-config-${n}`, defaultScoreCards: cards, readOnly: true, ensureFirstTier: true } as ComponentProps<typeof SettlementInfoTab>;
      await act(async () => { root.render(<SettlementInfoTab {...props} />); await new Promise((resolve) => setTimeout(resolve, 15)); });
    };
    await mountWith(() => new Promise(() => {}));
    expect(host.textContent).toContain("1개 차수 · 불러오는 중");
    await mountWith(async () => ({ ok: false, status: 500, json: async () => ({}) }));
    expect(host.textContent).toContain("1개 차수");
    expect(host.textContent).not.toContain("0개 차수");
  });

  it("확인 필요 차수가 없으면 종전과 같다", async () => {
    await render([doneTier("a", "1차", 1_000_000), doneTier("b", "2차", 2_000_000)]);
    expect(totalOf("[컨설턴트] 계약금 수수료")).toBe("1,200,000원");
    expect(noteOf("[컨설턴트] 계약금 수수료")).toBeNull();
  });
});
