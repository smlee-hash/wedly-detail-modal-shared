import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createGovSubsidyPanel, type GovHistorySourceContext, type GovSubsidyPanelConfig } from "./GovSubsidyPanel";

// 통합 「히스토리」 탭용 historySource(ctx)와 hiddenSubTabs 시험.
//
// 이 작업 사본에는 DOM 환경(jsdom)이 없어 history-owner 시험과 같은 꼴을 쓴다:
// ① 공용 부품(@wedly/ui-shared)·SettlementInfoTab 은 「받은 prop 을 잡아 두는 가짜」,
// ② 서버 렌더(renderToStaticMarkup)는 단추를 못 누르니 하위 탭 시작값만 시험이 정한다.
// 화면을 그리지 않는 시험은 Panel.historySource(ctx) 를 바로 부른다.

type TestComment = { id: string; text: string };
type HistoryPanelProps = { pageId: string };

const h = vi.hoisted(() => ({
  tab: "history" as string,
  historyProps: null as HistoryPanelProps | null,
  settlement: [] as Array<Record<string, unknown>>,
}));

vi.mock("react", async (importOriginal) => {
  const mod = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  const real = { ...mod, ...(mod.default ?? {}) } as Record<string, unknown> & { useState: (init: unknown) => unknown };
  return {
    ...real,
    default: real,
    useState: (init: unknown) => real.useState(init === "history" ? h.tab : init),
  };
});

vi.mock("@wedly/ui-shared", () => ({
  HistoryPanel: (props: HistoryPanelProps) => {
    h.historyProps = props;
    return null;
  },
  timeAgo: () => "",
  COMMON_BASIC_FIELD_SPECS: [],
  useDetailLoadState: () => ({ rowsLoadFailed: false }),
  checkApiResult: (res: { ok: boolean }) => (res.ok ? "none" : "http"),
  makePersistError: (_bad: string, reason: string) => new Error(reason),
  failureReason: (bad: string) => `요청 실패(${bad})`,
}));

vi.mock("./SettlementInfoTab", () => ({
  default: (props: Record<string, unknown>) => {
    h.settlement.push(props);
    return null;
  },
}));

type Rows = Parameters<GovSubsidyPanelConfig["filterPolicyRows"]>[0];
type RowT = Rows[number];
type CreateContract = (primaryRow: Record<string, unknown>) => Promise<string>;

const BASE = "/comments/";
const BLOCKED = "이 앱에서는 정부지원금 히스토리를 작성할 수 없습니다. ERP 또는 일루아에서 작성해 주세요.";
const LOCK = "지금 글을 남기면 이 회사에 계약 줄이 새로 생길 수 있어 입력을 잠갔습니다. 화면을 새로 고친 뒤 다시 열어 주세요.";
const NO_HISTORY = "아직 남겨진 히스토리가 없습니다.";
const PRIMARY = { _id: "co-1", "15사업자번호": "123-45-67890" };

const rowOf = (entryId: string, domain: string) => ({ entryId, domain, row: { _entry: entryId } }) as unknown as RowT;
const govRow = (entryId: string) => rowOf(entryId, "government-subsidy");
const freeRow = (entryId: string) => rowOf(entryId, "free-subsidy");
const domainOf = (r: RowT) => (r as unknown as { domain?: string }).domain;

function baseConfig(over: Partial<GovSubsidyPanelConfig> = {}): GovSubsidyPanelConfig {
  return {
    editable: true,
    allowStructureEdit: false,
    allowNonAdminEdit: true,
    ownSource: "hive",
    commentsPath: (id) => `${BASE}${id}`,
    contractFieldsPath: "/api/fields/contract",
    refundFieldsPath: "/api/fields/refund",
    settlementFieldsPath: "/api/fields/settlement",
    configPath: "/api/config",
    filterPolicyRows: (rows) => rows.filter((r) => domainOf(r) === "government-subsidy"),
    createContract: vi.fn<CreateContract>(async () => "p-new"),
    ...over,
  };
}

// 이력 줄 = 정부지원금 + 무상 지원금(받은 순서 그대로).
const historyConfig = (over: Partial<GovSubsidyPanelConfig> = {}) =>
  baseConfig({ filterHistoryRows: (rows) => rows.filter((r) => domainOf(r) === "government-subsidy" || domainOf(r) === "free-subsidy"), ...over });

function ctxOf(rows: Rows, over: Partial<GovHistorySourceContext> = {}): GovHistorySourceContext {
  return { rows, primaryRow: PRIMARY, isAdmin: true, ...over };
}

// 주소 뒤쪽(회사 계약 id)별 댓글 저장소 흉내. GET=읽기, 그 밖=쓰기(받은 글자를 한 줄 목록으로 돌려줌).
function installFetch(opts: { lists?: Record<string, TestComment[]>; failWrite?: boolean } = {}) {
  const calls: Array<{ method: string; url: string; body: unknown }> = [];
  const reply = (ok: boolean, data: unknown) => ({ ok, status: ok ? 200 : 500, json: async () => ({ success: ok, data }) });
  const fake = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ method, url, body });
    if (method === "GET") return reply(true, opts.lists?.[url.slice(BASE.length)] ?? []);
    if (opts.failWrite) return reply(false, null);
    return reply(true, [{ id: `new-${url.slice(BASE.length)}`, text: body.text }]);
  });
  vi.stubGlobal("fetch", fake);
  return {
    fake,
    calls,
    writes: () => calls.filter((c) => c.method !== "GET"),
    writeTrace: () => calls.filter((c) => c.method !== "GET").map((c) => `${c.method} ${c.url}`),
  };
}

function render(config: GovSubsidyPanelConfig, rows: Rows, extra: Record<string, unknown> = {}) {
  h.historyProps = null;
  h.settlement.length = 0;
  const adapter = { api: { currentUser: async () => ({ name: "tester" }) }, components: { MeetingsTab: () => null } };
  const Panel = createGovSubsidyPanel(config) as unknown as ComponentType<Record<string, unknown>>;
  return renderToStaticMarkup(createElement(Panel, { rows, primaryRow: PRIMARY, isAdmin: true, onSaved: vi.fn(), adapter, ...extra }));
}

// 하위 탭 단추 하나의 class 글자(눌린 모양은 bg-wedly-bg-blue 로 가려낸다).
function tabClass(html: string, label: string): string {
  const hit = new RegExp(`<button class="([^"]*)">${label}</button>`).exec(html);
  if (!hit) throw new Error(`하위 탭 단추 「${label}」 이 없다`);
  return hit[1];
}

beforeEach(() => {
  h.tab = "history";
  h.historyProps = null;
  h.settlement.length = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("historySource — 이력 줄이 있을 때", () => {
  it("이력 줄 둘(계약 A·무상 B)이면 둘을 no-store 로 읽어 합치고, 쓸 수 있고 폴링을 켠다", async () => {
    const be = installFetch({ lists: { A: [{ id: "ca", text: "계약 글" }], B: [{ id: "cb", text: "무상 글" }] } });
    const spec = createGovSubsidyPanel(historyConfig()).historySource(ctxOf([govRow("A"), freeRow("B")]));

    expect(await spec.adapter.fetch()).toEqual({ comments: [{ id: "ca", text: "계약 글" }, { id: "cb", text: "무상 글" }] });
    expect(be.fake).toHaveBeenCalledWith("/comments/A", { cache: "no-store" });
    expect(be.fake).toHaveBeenCalledWith("/comments/B", { cache: "no-store" });
    expect(spec.writable).toBe(true);
    expect(spec.poll).toBe(true);
  });

  it("같은 갈래: create 는 첫 이력 줄(A)에, edit 는 그 글을 읽어 온 줄(B)에 보낸다", async () => {
    const be = installFetch({ lists: { A: [{ id: "ca", text: "계약 글" }], B: [{ id: "cb", text: "무상 글" }] } });
    const spec = createGovSubsidyPanel(historyConfig()).historySource(ctxOf([govRow("A"), freeRow("B")]));

    await spec.adapter.fetch();
    await spec.adapter.create({ text: "새 글", category: "x" });
    await spec.adapter.edit({ commentId: "cb", text: "고친 글" });

    expect(be.writes()).toEqual([
      { method: "POST", url: "/comments/A", body: { text: "새 글", category: "x" } },
      { method: "PATCH", url: "/comments/B", body: { commentId: "cb", text: "고친 글" } },
    ]);
  });

  it("filterHistoryRows 미주입 + 계약 줄 A·C: 읽기도 쓰기도 첫 계약 A 하나만 쓴다", async () => {
    const be = installFetch({ lists: { A: [{ id: "ca", text: "계약 글" }], C: [{ id: "cc", text: "다른 계약 글" }] } });
    const spec = createGovSubsidyPanel(baseConfig()).historySource(ctxOf([govRow("A"), govRow("C")]));

    expect(await spec.adapter.fetch()).toEqual({ comments: [{ id: "ca", text: "계약 글" }] });
    expect(be.calls.map((c) => c.url)).toEqual(["/comments/A"]);
    expect(be.fake).toHaveBeenCalledWith("/comments/A", { cache: "no-store" });

    await spec.adapter.create({ text: "새 글" });
    await spec.adapter.edit({ commentId: "ca", text: "고침" });
    await spec.adapter.remove({ commentId: "ca" });
    expect(be.writeTrace()).toEqual(["POST /comments/A", "PATCH /comments/A", "DELETE /comments/A"]);
    expect(be.fake).toHaveBeenCalledWith("/comments/A", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "새 글" }),
    });
    expect(spec.writable).toBe(true);
    expect(spec.poll).toBe(true);
  });

  it("commentsReadOnly 면 writable 이 거짓이고, 쓰기는 안내 문구로 거절되며 POST 를 한 번도 보내지 않는다", async () => {
    for (const config of [historyConfig({ commentsReadOnly: true }), baseConfig({ commentsReadOnly: true })]) {
      const be = installFetch({ lists: { A: [{ id: "ca", text: "계약 글" }] } });
      const spec = createGovSubsidyPanel(config).historySource(ctxOf([govRow("A")]));

      expect(spec.writable).toBe(false);
      expect((await spec.adapter.fetch()).comments).toEqual([{ id: "ca", text: "계약 글" }]); // 읽기는 된다
      await expect(spec.adapter.create({ text: "x" })).rejects.toThrow(BLOCKED);
      await expect(spec.adapter.edit({ commentId: "ca", text: "x" })).rejects.toThrow(BLOCKED);
      await expect(spec.adapter.remove({ commentId: "ca" })).rejects.toThrow(BLOCKED);
      expect(be.writes()).toEqual([]);
    }
  });
});

describe("historySource — 이력 줄이 없을 때", () => {
  it("행을 못 불러왔으면(rowsLoadFailed) 읽기·쓰기 모두 잠금 문구로 거절하고 계약 줄을 만들지 않는다", async () => {
    const be = installFetch();
    const createContract = vi.fn<CreateContract>(async () => "p-new");
    const spec = createGovSubsidyPanel(baseConfig({ createContract })).historySource(ctxOf([], { rowsLoadFailed: true }));

    expect(spec.writable).toBe(false);
    expect(spec.poll).toBe(false);
    await expect(spec.adapter.fetch()).rejects.toThrow(LOCK);
    await expect(spec.adapter.create({ text: "x" })).rejects.toThrow(LOCK);
    await expect(spec.adapter.edit({ commentId: "c", text: "x" })).rejects.toThrow(LOCK);
    await expect(spec.adapter.remove({ commentId: "c" })).rejects.toThrow(LOCK);
    expect(createContract).not.toHaveBeenCalled();
    expect(be.calls).toEqual([]);
  });

  it("행 없음 + createContract 있음: 첫 글이 계약 줄을 한 번 만들고 그 id 로 POST 한 뒤 onSaved 를 부른다", async () => {
    const be = installFetch();
    const createContract = vi.fn<CreateContract>(async () => "p-new");
    const onSaved = vi.fn<() => void>();
    const spec = createGovSubsidyPanel(baseConfig({ createContract })).historySource(ctxOf([], { onSaved }));

    expect(spec.writable).toBe(true);
    expect(spec.poll).toBe(false);
    expect(await spec.adapter.fetch()).toEqual({ comments: [] });
    await expect(spec.adapter.edit({ commentId: "c", text: "x" })).rejects.toThrow(NO_HISTORY);
    await expect(spec.adapter.remove({ commentId: "c" })).rejects.toThrow(NO_HISTORY);

    const list = await spec.adapter.create({ text: "첫 메모" });

    expect(createContract).toHaveBeenCalledTimes(1);
    expect(createContract).toHaveBeenCalledWith(PRIMARY);
    expect(be.writes()).toEqual([{ method: "POST", url: "/comments/p-new", body: { text: "첫 메모" } }]);
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(list).toEqual([{ id: "new-p-new", text: "첫 메모" }]); // 응답 목록 그대로
  });

  it("행 없음 + POST 실패(500)면 create 가 거절되고 onSaved 는 부르지 않는다", async () => {
    installFetch({ failWrite: true });
    const onSaved = vi.fn<() => void>();
    const spec = createGovSubsidyPanel(baseConfig()).historySource(ctxOf([], { onSaved }));

    await expect(spec.adapter.create({ text: "첫 메모" })).rejects.toThrow("요청 실패");
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("같은 공장의 historySource 둘(같은 회사)이 동시에 첫 글을 써도 계약 줄은 하나, POST 는 같은 id 로 둘", async () => {
    const be = installFetch();
    const createContract = vi.fn<CreateContract>(async () => "p-new");
    const Panel = createGovSubsidyPanel(baseConfig({ createContract }));
    const first = Panel.historySource(ctxOf([]));
    const second = Panel.historySource(ctxOf([]));

    await Promise.all([first.adapter.create({ text: "하나" }), second.adapter.create({ text: "둘" })]);

    expect(createContract).toHaveBeenCalledTimes(1);
    expect(be.writeTrace()).toEqual(["POST /comments/p-new", "POST /comments/p-new"]);
  });

  it("createContract 가 한 번 실패하면 다음 첫 글은 계약 줄 만들기를 다시 시도한다", async () => {
    const be = installFetch();
    const createContract = vi
      .fn<CreateContract>()
      .mockRejectedValueOnce(new Error("계약 만들기 실패"))
      .mockResolvedValueOnce("p-new");
    const spec = createGovSubsidyPanel(baseConfig({ createContract })).historySource(ctxOf([]));

    await expect(spec.adapter.create({ text: "첫 시도" })).rejects.toThrow("계약 만들기 실패");
    expect(be.writes()).toEqual([]);

    await spec.adapter.create({ text: "다시" });
    expect(createContract).toHaveBeenCalledTimes(2);
    expect(be.writeTrace()).toEqual(["POST /comments/p-new"]);
  });

  it("만든 계약 줄이 아직 목록에 안 보이면 다시 만들지 않고, 보이게 된 뒤엔 기록을 비운다", async () => {
    installFetch();
    const createContract = vi.fn<CreateContract>(async () => "p-new");
    const Panel = createGovSubsidyPanel(baseConfig({ createContract }));

    await Panel.historySource(ctxOf([])).adapter.create({ text: "하나" });
    await Panel.historySource(ctxOf([])).adapter.create({ text: "둘" }); // 아직 목록이 비어 있음 → 같은 줄 재사용
    expect(createContract).toHaveBeenCalledTimes(1);

    Panel.historySource(ctxOf([govRow("p-new")])); // 만든 줄이 보인다 → 기록을 비운다
    await new Promise<void>((resolve) => setTimeout(resolve, 0));

    await Panel.historySource(ctxOf([])).adapter.create({ text: "셋" }); // 그 줄이 사라진 뒤엔 새로 만든다
    expect(createContract).toHaveBeenCalledTimes(2);
  });

  it("계약 줄(정부지원금)은 있는데 filterHistoryRows 가 빈 배열이면 계약 줄을 만들지 않고 그 계약 줄로 POST 한다", async () => {
    const be = installFetch();
    const createContract = vi.fn<CreateContract>(async () => "p-new");
    const spec = createGovSubsidyPanel(historyConfig({ createContract, filterHistoryRows: () => [] })).historySource(ctxOf([govRow("A")]));

    expect(spec.writable).toBe(true);
    await spec.adapter.create({ text: "글" });

    expect(createContract).not.toHaveBeenCalled();
    expect(be.writes()).toEqual([{ method: "POST", url: "/comments/A", body: { text: "글" } }]);
  });

  it("값 편집 불가 + commentsReadOnly + 행 없음이면(empty) 쓸 수 없고 거절되며 계약 줄을 만들지 않는다", async () => {
    const be = installFetch();
    const createContract = vi.fn<CreateContract>(async () => "p-new");
    const spec = createGovSubsidyPanel(baseConfig({ editable: false, commentsReadOnly: true, createContract })).historySource(ctxOf([]));

    expect(spec.writable).toBe(false);
    expect(spec.poll).toBe(false);
    expect(await spec.adapter.fetch()).toEqual({ comments: [] });
    await expect(spec.adapter.create({ text: "x" })).rejects.toThrow(BLOCKED);
    await expect(spec.adapter.edit({ commentId: "c", text: "x" })).rejects.toThrow(BLOCKED);
    await expect(spec.adapter.remove({ commentId: "c" })).rejects.toThrow(BLOCKED);
    expect(createContract).not.toHaveBeenCalled();
    expect(be.calls).toEqual([]);
  });

  it("ctx.allRows 에만 있는 계약 줄은 고르지 않는다(rows 기준) — 첫 글 갈래가 되어 새 계약 줄로 쓴다", async () => {
    const be = installFetch();
    const createContract = vi.fn<CreateContract>(async () => "p-new");
    const spec = createGovSubsidyPanel(baseConfig({ createContract })).historySource(ctxOf([], { allRows: [govRow("A")] }));

    expect(spec.writable).toBe(true);
    expect(await spec.adapter.fetch()).toEqual({ comments: [] });
    expect(be.calls).toEqual([]);

    await spec.adapter.create({ text: "글" });
    expect(createContract).toHaveBeenCalledTimes(1);
    expect(be.writes()).toEqual([{ method: "POST", url: "/comments/p-new", body: { text: "글" } }]);
  });

  it("행 없음 + createContract 있음(첫 글이 계약 줄을 만듦)이면 createsOnFirstWrite 가 참이다", () => {
    installFetch();
    const createContract = vi.fn<CreateContract>(async () => "p-new");
    const spec = createGovSubsidyPanel(baseConfig({ createContract })).historySource(ctxOf([]));

    expect(spec.writable).toBe(true);
    expect(spec.createsOnFirstWrite).toBe(true);
    expect(createContract).not.toHaveBeenCalled();
  });

  it("계약 줄은 있고 filterHistoryRows 가 빈 배열이면(그 줄에 붙임) createsOnFirstWrite 가 거짓이다", () => {
    installFetch();
    const createContract = vi.fn<CreateContract>(async () => "p-new");
    const spec = createGovSubsidyPanel(historyConfig({ createContract, filterHistoryRows: () => [] })).historySource(ctxOf([govRow("A")]));

    expect(spec.writable).toBe(true);
    expect(spec.createsOnFirstWrite).toBe(false);
  });

  it("이력 줄이 있으면(기존 줄에 씀) createsOnFirstWrite 가 참이 아니다", () => {
    installFetch();
    const createContract = vi.fn<CreateContract>(async () => "p-new");
    const spec = createGovSubsidyPanel(historyConfig({ createContract })).historySource(ctxOf([govRow("A")]));

    expect(spec.writable).toBe(true);
    expect(spec.createsOnFirstWrite === true).toBe(false);
  });
});

// NO.847 — 예전 패널의 `config.editable || canWriteHistory ? isAdmin : false` 규칙을 통합 탭 분야 설정에 그대로 싣는다.
// adminCanModify = editable || (commentsReadOnly !== true). panel·composer 문에만 싣고 loadFailed·empty(마지막 막힌 반환)에는 없다.
describe("historySource — adminCanModify (관리자가 남의 글·다른 앱 글도 고치고 지우는 규칙)", () => {
  it("panel 문(이력 줄 있음): 값 편집 불가(editable false) + commentsReadOnly 없음이면 참이다", () => {
    installFetch();
    const spec = createGovSubsidyPanel(historyConfig({ editable: false })).historySource(ctxOf([govRow("A"), freeRow("B")]));

    expect(spec.adminCanModify).toBe(true);
  });

  it("panel 문(한 줄 통로, filterHistoryRows 미주입): 값 편집 불가 + commentsReadOnly 없음이면 참이다", () => {
    installFetch();
    const spec = createGovSubsidyPanel(baseConfig({ editable: false })).historySource(ctxOf([govRow("A")]));

    expect(spec.adminCanModify).toBe(true);
  });

  it("panel 문(이력 줄 있음): editable true + commentsReadOnly true 이면 참이다", () => {
    installFetch();
    const spec = createGovSubsidyPanel(historyConfig({ editable: true, commentsReadOnly: true })).historySource(ctxOf([govRow("A"), freeRow("B")]));

    expect(spec.adminCanModify).toBe(true);
  });

  it("panel 문(한 줄 통로): editable true + commentsReadOnly true 이면 참이다", () => {
    installFetch();
    const spec = createGovSubsidyPanel(baseConfig({ editable: true, commentsReadOnly: true })).historySource(ctxOf([govRow("A")]));

    expect(spec.adminCanModify).toBe(true);
  });

  it("panel 문(이력 줄 있음): editable false + commentsReadOnly true 이면 거짓(false)이다 — 두 권한이 다 없다", () => {
    installFetch();
    const spec = createGovSubsidyPanel(historyConfig({ editable: false, commentsReadOnly: true })).historySource(ctxOf([govRow("A"), freeRow("B")]));

    expect(spec.adminCanModify).toBe(false);
  });

  it("panel 문(한 줄 통로): editable false + commentsReadOnly true 이면 거짓(false)이다 — 두 권한이 다 없다", () => {
    installFetch();
    const spec = createGovSubsidyPanel(baseConfig({ editable: false, commentsReadOnly: true })).historySource(ctxOf([govRow("A")]));

    expect(spec.adminCanModify).toBe(false);
  });

  it("empty 문(행 없음 + editable false + commentsReadOnly true): 마지막 막힌 반환이라 adminCanModify 는 undefined 이다", () => {
    installFetch();
    const spec = createGovSubsidyPanel(baseConfig({ editable: false, commentsReadOnly: true })).historySource(ctxOf([]));

    expect(spec.writable).toBe(false);
    expect(spec.adminCanModify).toBeUndefined();
  });

  it("composer 문(이력 줄 없음 + 계약 만들기 가능): editable false + commentsReadOnly 없음이면 참이다(규칙과 같음)", () => {
    installFetch();
    const spec = createGovSubsidyPanel(baseConfig({ editable: false })).historySource(ctxOf([]));

    expect(spec.createsOnFirstWrite).toBe(true); // composer 문임을 확인
    expect(spec.adminCanModify).toBe(true);
  });

  it("composer 문(이력 줄 없음 + 계약 만들기 가능): editable true + commentsReadOnly true 이면 참이다(규칙과 같음)", () => {
    installFetch();
    const spec = createGovSubsidyPanel(baseConfig({ editable: true, commentsReadOnly: true })).historySource(ctxOf([]));

    expect(spec.createsOnFirstWrite).toBe(true); // composer 문임을 확인
    expect(spec.adminCanModify).toBe(true);
  });

  it("loadFailed 문(행을 못 불러옴)에는 adminCanModify 가 undefined 이다", () => {
    installFetch();
    const spec = createGovSubsidyPanel(baseConfig()).historySource(ctxOf([], { rowsLoadFailed: true }));

    expect(spec.writable).toBe(false);
    expect(spec.adminCanModify).toBeUndefined();
  });
});

describe("부품 그대로 · hiddenSubTabs", () => {
  it("hiddenSubTabs 없이 그리면 하위 탭 줄에 「히스토리」 가 있고 기존 HistoryPanel 이 그려진다", () => {
    installFetch();
    const config = baseConfig();
    const html = render(config, [govRow("p1")]);

    expect(typeof createGovSubsidyPanel(config).historySource).toBe("function");
    expect(html).toContain(">히스토리</button>");
    expect(tabClass(html, "히스토리")).toContain("bg-wedly-bg-blue");
    expect(h.historyProps?.pageId).toBe("p1");
    expect(h.settlement).toEqual([]);
  });

  it("hiddenSubTabs 가 빈 배열이어도 안 넘긴 것과 글자가 같다", () => {
    installFetch();
    const config = baseConfig();
    expect(render(config, [govRow("p1")], { hiddenSubTabs: [] })).toBe(render(config, [govRow("p1")]));
  });

  it("hiddenSubTabs [\"history\"]: 「히스토리」 단추가 없고 「계약정보」 가 눌린 모양이며 계약정보 부품이 그려진다", () => {
    installFetch();
    const html = render(baseConfig(), [govRow("p1")], { hiddenSubTabs: ["history"] });

    expect(html).not.toContain(">히스토리</button>");
    expect(tabClass(html, "계약정보")).toContain("bg-wedly-bg-blue");
    expect(tabClass(html, "정산정보")).not.toContain("bg-wedly-bg-blue");
    expect(h.historyProps).toBeNull();
    expect(h.settlement.map((s) => s.storagePrefix)).toEqual(["contract"]);
  });

  it("숨기지 않은 탭이 지금 탭이면 그대로 두고, 나머지 단추도 그대로 그린다", () => {
    installFetch();
    h.tab = "settlement";
    const html = render(baseConfig(), [govRow("p1")], { hiddenSubTabs: ["history"] });

    expect(tabClass(html, "정산정보")).toContain("bg-wedly-bg-blue");
    expect(tabClass(html, "계약정보")).not.toContain("bg-wedly-bg-blue");
    expect(html).toContain(">환불정보</button>");
    expect(html).toContain(">미팅정보</button>");
    expect(h.settlement.map((s) => s.storagePrefix)).toEqual(["settlement"]);
  });
});

describe("historySource — 연락처 전용·미식별 행의 첫 계약 만들기 분리(NO.847 리뷰 P1)", () => {
  it("_id·사업자번호가 없는 연락처 전용 업체 A·B 는 각각 자기 계약 줄을 만든다", async () => {
    const be = installFetch();
    const createContract = vi
      .fn<CreateContract>()
      .mockResolvedValueOnce("local-A")
      .mockResolvedValueOnce("local-B");
    const Panel = createGovSubsidyPanel(baseConfig({ createContract }));

    const rowA = { "02상호명": "A업체", "15사업자번호": "", "04연락처": "010-1111-1111" };
    const rowB = { "02상호명": "B업체", "15사업자번호": "", "04연락처": "010-2222-2222" };

    await Panel.historySource(ctxOf([], { primaryRow: rowA })).adapter.create({ text: "A 첫 메모" });
    await Panel.historySource(ctxOf([], { primaryRow: rowB })).adapter.create({ text: "B 첫 메모" });

    expect(createContract).toHaveBeenCalledTimes(2);
    expect(be.writeTrace()).toEqual(["POST /comments/local-A", "POST /comments/local-B"]);
  });

  it("_id·사업자번호·연락처가 모두 비어 있는 두 행은 전역 계약 생성 기록을 공유하지 않는다", async () => {
    const be = installFetch();
    const createContract = vi
      .fn<CreateContract>()
      .mockResolvedValueOnce("anon-1")
      .mockResolvedValueOnce("anon-2");
    const Panel = createGovSubsidyPanel(baseConfig({ createContract }));

    await Panel.historySource(ctxOf([], { primaryRow: { "02상호명": "무명A" } })).adapter.create({ text: "메모1" });
    await Panel.historySource(ctxOf([], { primaryRow: { "02상호명": "무명B" } })).adapter.create({ text: "메모2" });

    expect(createContract).toHaveBeenCalledTimes(2);
    expect(be.writeTrace()).toEqual(["POST /comments/anon-1", "POST /comments/anon-2"]);
  });

  it("미식별 행에서 createContract 가 1회 실패해도 같은 spec 으로 재시도 저장에 성공한다", async () => {
    const be = installFetch();
    const createContract = vi
      .fn<CreateContract>()
      .mockRejectedValueOnce(new Error("일시적 오류"))
      .mockResolvedValueOnce("anon-retry-ok");
    const spec = createGovSubsidyPanel(baseConfig({ createContract })).historySource(ctxOf([], { primaryRow: { "02상호명": "무명재시도" } }));

    await expect(spec.adapter.create({ text: "첫 시도" })).rejects.toThrow("일시적 오류");
    await spec.adapter.create({ text: "재시도" });

    expect(createContract).toHaveBeenCalledTimes(2);
    expect(be.writeTrace()).toEqual(["POST /comments/anon-retry-ok"]);
  });

  it("같은 연락처 전용 업체(하이픈 표기 차이 포함)의 동시 첫 글은 계약 줄을 하나만 만든다", async () => {
    const be = installFetch();
    let resolveCreate!: (id: string) => void;
    const createContract = vi.fn<CreateContract>(() => new Promise<string>((r) => { resolveCreate = r; }));
    const Panel = createGovSubsidyPanel(baseConfig({ createContract }));

    const p1 = Panel.historySource(ctxOf([], { primaryRow: { "04연락처": "010-3333-4444" } })).adapter.create({ text: "하나" });
    const p2 = Panel.historySource(ctxOf([], { primaryRow: { "03대표연락처": "01033334444" } })).adapter.create({ text: "둘" });
    resolveCreate("shared-phone-row");
    await Promise.all([p1, p2]);

    expect(createContract).toHaveBeenCalledTimes(1);
    expect(be.writeTrace()).toEqual(["POST /comments/shared-phone-row", "POST /comments/shared-phone-row"]);
  });
});
