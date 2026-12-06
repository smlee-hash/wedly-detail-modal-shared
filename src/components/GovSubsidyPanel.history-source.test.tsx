// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { SectionPanelProps } from "@wedly/ui-shared";
import { createGovSubsidyPanel, type GovHistorySourceContext, type GovSubsidyPanelConfig } from "./GovSubsidyPanel";
import { HISTORY_LOCK_BODY } from "./gov-contract-lock";

const observedHistory = vi.hoisted(() => ({ ids: [] as string[] }));
vi.mock("@wedly/ui-shared", async importOriginal => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, HistoryPanel: ({ pageId, adapter }: { pageId: string; adapter: { fetch: () => Promise<unknown> } }) => {
    observedHistory.ids.push(pageId);
    React.useEffect(() => { void adapter.fetch(); }, [adapter]);
    return <div>기존 상담 기록</div>;
  } };
});
vi.mock("./SettlementInfoTab", () => ({ default: () => null }));

afterEach(() => { vi.unstubAllGlobals(); observedHistory.ids.length = 0; });

type Rows = SectionPanelProps["rows"];
type FakeResponse = { ok: boolean; status: number; json: () => Promise<unknown> };

const BLOCKED = "이 앱에서는 정부지원금 히스토리를 작성할 수 없습니다. ERP 또는 일루아에서 작성해 주세요.";
const NO_ENTRY = "아직 남겨진 히스토리가 없습니다.";
const POSTED_AT = "2026-02-01T00:00:00.000Z";
const PRIMARY = { _id: "customer-anchor" };

// 줄(계약 A·무상 B)마다 서버에 이미 있는 글 — 오래된 글부터 합쳐 보이는지 보려고 날짜를 다르게 둔다.
const SERVER: Record<string, unknown[]> = {
  A: [{ id: "a1", text: "계약 글", createdAt: "2026-01-01T00:00:00.000Z" }],
  B: [{ id: "b1", text: "무상 글", createdAt: "2026-01-02T00:00:00.000Z" }],
};

const govRow = (entryId: string) => ({ domain: "government-subsidy", domainLabel: "정부지원금", entryId, row: {} });
const freeRow = (entryId: string) => ({ domain: "free-subsidy", domainLabel: "무상지원금", entryId, row: {} });
const asRows = (...items: object[]) => items as unknown as Rows;

function makeConfig(overrides: Partial<GovSubsidyPanelConfig> = {}): GovSubsidyPanelConfig {
  return {
    editable: true, allowStructureEdit: false, ownSource: "erp", commentsPath: id => `/comments/${id}`,
    contractFieldsPath: "/fields-contract", settlementFieldsPath: "/fields-settlement", refundFieldsPath: "/fields-refund",
    configPath: "/config",
    filterPolicyRows: rows => rows.filter(row => row.domain === "government-subsidy"),
    filterHistoryRows: rows => rows.filter(row => row.domain === "government-subsidy" || row.domain === "free-subsidy"),
    ...overrides,
  };
}

function ctxOf(rows: Rows, extra: Partial<GovHistorySourceContext> = {}): GovHistorySourceContext {
  return { rows, primaryRow: PRIMARY, isAdmin: true, ...extra };
}

const reply = (data: unknown): FakeResponse => ({ ok: true, status: 200, json: async () => ({ success: true, data }) });

// 읽기는 줄마다 서버 글을, 쓰기는 「방금 쓴 글 하나」를 돌려준다. failWrites 면 쓰기만 실패한다.
function makeFetcher(opts: { failWrites?: boolean } = {}) {
  return vi.fn<(url: string, init?: RequestInit) => Promise<FakeResponse>>(async (url, init) => {
    if ((init?.method ?? "GET") === "GET") return reply(SERVER[url.replace("/comments/", "")] ?? []);
    if (opts.failWrites) return { ok: false, status: 500, json: async () => ({ success: false }) };
    const { text } = JSON.parse(String(init?.body)) as { text?: string };
    return reply([{ id: "posted", text, createdAt: POSTED_AT }]);
  });
}

// 보낸 쓰기(POST·PATCH·DELETE)만 주소·방식·본문으로 추린다.
function writesOf(fetcher: ReturnType<typeof makeFetcher>) {
  return fetcher.mock.calls
    .filter(([, init]) => init?.method !== undefined)
    .map(([url, init]) => {
      const body = init?.body;
      return { method: init?.method, url, body: typeof body === "string" ? (JSON.parse(body) as unknown) : undefined };
    });
}

const idsOf = (list: ReadonlyArray<unknown>) => list.map(c => (c as { id?: unknown }).id);
const outcomeOf = (p: Promise<unknown>) => p.then(() => "성공", () => "거절");
function must<T>(value: T | undefined, name: string): T {
  if (value === undefined) throw new Error(`${name} 없음`);
  return value;
}

it("1 이력 줄 둘(계약 A·무상 B)이면 두 줄을 no-store 로 읽어 합치고 writable·poll 이 참이다", async () => {
  const fetcher = makeFetcher();
  vi.stubGlobal("fetch", fetcher);
  const Panel = createGovSubsidyPanel(makeConfig());
  const spec = Panel.historySource(ctxOf(asRows(govRow("A"), freeRow("B"))));
  const { comments } = await spec.adapter.fetch();
  expect(fetcher).toHaveBeenCalledWith("/comments/A", { cache: "no-store" });
  expect(fetcher).toHaveBeenCalledWith("/comments/B", { cache: "no-store" });
  expect(idsOf(comments)).toEqual(["a1", "b1"]);
  expect(spec.writable).toBe(true);
  expect(spec.poll).toBe(true);
});

it("2 같은 갈래: create 는 첫 이력 줄(A)에 POST, edit 는 그 글을 읽어 온 줄(B)로 PATCH 한다", async () => {
  const fetcher = makeFetcher();
  vi.stubGlobal("fetch", fetcher);
  const Panel = createGovSubsidyPanel(makeConfig());
  const spec = Panel.historySource(ctxOf(asRows(govRow("A"), freeRow("B"))));
  await spec.adapter.fetch();
  await spec.adapter.create({ text: "새 글" });
  await spec.adapter.edit({ commentId: "b1", text: "고친 글" });
  expect(writesOf(fetcher)).toEqual([
    { method: "POST", url: "/comments/A", body: { text: "새 글" } },
    { method: "PATCH", url: "/comments/B", body: { commentId: "b1", text: "고친 글" } },
  ]);
});

it("3 commentsReadOnly 면 writable 이 거짓이고 create·edit·remove 가 거절되며 쓰기를 한 번도 보내지 않는다", async () => {
  const fetcher = makeFetcher();
  vi.stubGlobal("fetch", fetcher);
  const Panel = createGovSubsidyPanel(makeConfig({ commentsReadOnly: true }));
  const spec = Panel.historySource(ctxOf(asRows(govRow("A"))));
  expect(spec.writable).toBe(false);
  await expect(spec.adapter.create({ text: "글" })).rejects.toThrow(BLOCKED);
  await expect(spec.adapter.edit({ commentId: "a1", text: "글" })).rejects.toThrow(BLOCKED);
  await expect(spec.adapter.remove({ commentId: "a1" })).rejects.toThrow(BLOCKED);
  expect(writesOf(fetcher)).toEqual([]);
});

it("4 buildKakaoReport 설정이 있으면 B 글 id 로 config.buildKakaoReport(\"B\", id) 를 부르고, 없으면 undefined 다", async () => {
  vi.stubGlobal("fetch", makeFetcher());
  const buildKakaoReport = vi.fn<NonNullable<GovSubsidyPanelConfig["buildKakaoReport"]>>(async () => "보고문");
  const rows = asRows(govRow("A"), freeRow("B"));
  const spec = createGovSubsidyPanel(makeConfig({ buildKakaoReport })).historySource(ctxOf(rows));
  const build = must(spec.buildKakaoReport, "buildKakaoReport");
  // 아직 어느 계약 글인지 모르면 보고문을 만들지 않는다.
  await expect(build("b1")).rejects.toThrow("확인하지 못했습니다");
  expect(buildKakaoReport).toHaveBeenCalledTimes(0);
  await spec.adapter.fetch();
  await expect(build("b1")).resolves.toBe("보고문");
  expect(buildKakaoReport).toHaveBeenCalledWith("B", "b1");
  const plain = createGovSubsidyPanel(makeConfig()).historySource(ctxOf(rows));
  expect(plain.buildKakaoReport).toBe(undefined);
});

it("5 historyComposerExtra·onHistorySent 가 첫 이력 줄 id 로 불린다", async () => {
  vi.stubGlobal("fetch", makeFetcher());
  const historyComposerExtra = vi.fn<NonNullable<GovSubsidyPanelConfig["historyComposerExtra"]>>(id => `보조칸-${id}`);
  const onHistorySent = vi.fn<NonNullable<GovSubsidyPanelConfig["onHistorySent"]>>(async () => {});
  const rows = asRows(govRow("A"), freeRow("B"));
  const spec = createGovSubsidyPanel(makeConfig({ historyComposerExtra, onHistorySent })).historySource(ctxOf(rows));
  expect(historyComposerExtra).toHaveBeenCalledWith("A");
  expect(spec.composerExtra).toBe("보조칸-A");
  await must(spec.onSent, "onSent")("메모");
  expect(onHistorySent).toHaveBeenCalledWith("A", "메모");
  const plain = createGovSubsidyPanel(makeConfig()).historySource(ctxOf(rows));
  expect(plain.composerExtra).toBe(undefined);
  expect(plain.onSent).toBe(undefined);
});

it("6 rowsLoadFailed 참 + 행 없음: fetch·create 가 HISTORY_LOCK_BODY 로 거절되고 writable 이 거짓이며 계약을 만들지 않는다", async () => {
  const fetcher = makeFetcher();
  vi.stubGlobal("fetch", fetcher);
  const createContract = vi.fn<NonNullable<GovSubsidyPanelConfig["createContract"]>>(async () => "created-policy");
  const spec = createGovSubsidyPanel(makeConfig({ createContract })).historySource(ctxOf(asRows(), { rowsLoadFailed: true }));
  expect(spec.writable).toBe(false);
  expect(spec.poll).toBe(false);
  await expect(spec.adapter.fetch()).rejects.toThrow(HISTORY_LOCK_BODY);
  await expect(spec.adapter.create({ text: "첫 메모" })).rejects.toThrow(HISTORY_LOCK_BODY);
  await expect(spec.adapter.edit({ commentId: "a1", text: "글" })).rejects.toThrow(HISTORY_LOCK_BODY);
  await expect(spec.adapter.remove({ commentId: "a1" })).rejects.toThrow(HISTORY_LOCK_BODY);
  expect(createContract).toHaveBeenCalledTimes(0);
  expect(fetcher).toHaveBeenCalledTimes(0);
});

it("7 행 없음 + createContract 있음: 첫 글이 계약 줄을 만들어 그 id 로 POST 하고 onSaved 를 한 번 부르며 응답 목록을 돌려준다", async () => {
  const fetcher = makeFetcher();
  vi.stubGlobal("fetch", fetcher);
  const createContract = vi.fn<NonNullable<GovSubsidyPanelConfig["createContract"]>>(async () => "created-policy");
  const onSaved = vi.fn();
  // 첫 글 입력칸에는 보조칸·저장 뒤 처리·카톡 보고문이 없다(지금 패널과 같다).
  const Panel = createGovSubsidyPanel(makeConfig({
    createContract,
    historyComposerExtra: () => "보조칸",
    onHistorySent: async () => {},
    buildKakaoReport: async () => "보고문",
  }));
  const spec = Panel.historySource(ctxOf(asRows(), { onSaved }));
  expect(spec.writable).toBe(true);
  expect(spec.poll).toBe(false);
  expect(typeof spec.adapter.uploadImage).toBe("function");
  expect(spec.composerExtra).toBe(undefined);
  expect(spec.onSent).toBe(undefined);
  expect(spec.buildKakaoReport).toBe(undefined);
  await expect(spec.adapter.fetch()).resolves.toEqual({ comments: [] });
  await expect(spec.adapter.edit({ commentId: "a1", text: "글" })).rejects.toThrow(NO_ENTRY);
  await expect(spec.adapter.remove({ commentId: "a1" })).rejects.toThrow(NO_ENTRY);
  const list = await spec.adapter.create({ text: "첫 메모" });
  expect(createContract).toHaveBeenCalledTimes(1);
  expect(createContract).toHaveBeenCalledWith(PRIMARY);
  expect(writesOf(fetcher)).toEqual([{ method: "POST", url: "/comments/created-policy", body: { text: "첫 메모" } }]);
  expect(onSaved).toHaveBeenCalledTimes(1);
  expect(list).toEqual([{ id: "posted", text: "첫 메모", createdAt: POSTED_AT }]);
});

it("8 행 없음 + POST 실패: create 가 거절되고 onSaved 는 부르지 않는다", async () => {
  const fetcher = makeFetcher({ failWrites: true });
  vi.stubGlobal("fetch", fetcher);
  const createContract = vi.fn<NonNullable<GovSubsidyPanelConfig["createContract"]>>(async () => "created-policy");
  const onSaved = vi.fn();
  const spec = createGovSubsidyPanel(makeConfig({ createContract })).historySource(ctxOf(asRows(), { onSaved }));
  expect(await outcomeOf(spec.adapter.create({ text: "첫 메모" }))).toBe("거절");
  expect(writesOf(fetcher).map(w => w.method)).toEqual(["POST"]);
  expect(onSaved).toHaveBeenCalledTimes(0);
});

it("9 같은 공장의 historySource 둘이 동시에 첫 글을 써도 계약 줄은 한 번만 만들고 같은 id 로 POST 한다", async () => {
  const fetcher = makeFetcher();
  vi.stubGlobal("fetch", fetcher);
  const createContract = vi.fn<NonNullable<GovSubsidyPanelConfig["createContract"]>>(async () => "created-policy");
  const Panel = createGovSubsidyPanel(makeConfig({ createContract }));
  const first = Panel.historySource(ctxOf(asRows(), { primaryRow: { _id: "same-company", from: "패널" } }));
  const second = Panel.historySource(ctxOf(asRows(), { primaryRow: { _id: "same-company", from: "통합 탭" } }));
  await Promise.all([first.adapter.create({ text: "가" }), second.adapter.create({ text: "나" })]);
  expect(createContract).toHaveBeenCalledTimes(1);
  expect(writesOf(fetcher)).toEqual([
    { method: "POST", url: "/comments/created-policy", body: { text: "가" } },
    { method: "POST", url: "/comments/created-policy", body: { text: "나" } },
  ]);
});

it("10 계약 줄은 있고 이력 줄 필터가 그 줄을 빼면 계약을 새로 만들지 않고 그 계약 줄 id 로 POST 한다", async () => {
  const fetcher = makeFetcher();
  vi.stubGlobal("fetch", fetcher);
  const createContract = vi.fn<NonNullable<GovSubsidyPanelConfig["createContract"]>>(async () => "created-policy");
  const Panel = createGovSubsidyPanel(makeConfig({ createContract, filterHistoryRows: () => [] }));
  const spec = Panel.historySource(ctxOf(asRows(govRow("P1"))));
  expect(spec.writable).toBe(true);
  await spec.adapter.create({ text: "메모" });
  expect(createContract).toHaveBeenCalledTimes(0);
  expect(writesOf(fetcher)).toEqual([{ method: "POST", url: "/comments/P1", body: { text: "메모" } }]);
});

it("11 editable 거짓 + commentsReadOnly 참 + 행 없음: writable 거짓이고 create 가 거절되며 계약을 만들지 않는다", async () => {
  const fetcher = makeFetcher();
  vi.stubGlobal("fetch", fetcher);
  const createContract = vi.fn<NonNullable<GovSubsidyPanelConfig["createContract"]>>(async () => "created-policy");
  const spec = createGovSubsidyPanel(makeConfig({ editable: false, commentsReadOnly: true, createContract }))
    .historySource(ctxOf(asRows()));
  expect(spec.writable).toBe(false);
  expect(spec.poll).toBe(false);
  await expect(spec.adapter.fetch()).resolves.toEqual({ comments: [] });
  await expect(spec.adapter.create({ text: "첫 메모" })).rejects.toThrow(BLOCKED);
  await expect(spec.adapter.edit({ commentId: "a1", text: "글" })).rejects.toThrow(BLOCKED);
  await expect(spec.adapter.remove({ commentId: "a1" })).rejects.toThrow(BLOCKED);
  expect(createContract).toHaveBeenCalledTimes(0);
  expect(writesOf(fetcher)).toEqual([]);
});

it("12 allRows 가 있으면 rows 대신 allRows 에서 줄을 고르고, 비어 있으면 rows 로 돌아간다", async () => {
  const fetcher = makeFetcher();
  vi.stubGlobal("fetch", fetcher);
  const Panel = createGovSubsidyPanel(makeConfig());
  const rows = asRows(freeRow("B"));
  const spec = Panel.historySource(ctxOf(rows, { allRows: asRows(govRow("A"), freeRow("B")) }));
  const { comments } = await spec.adapter.fetch();
  expect(idsOf(comments)).toEqual(["a1", "b1"]);
  await spec.adapter.create({ text: "글" });
  expect(writesOf(fetcher).map(w => w.url)).toEqual(["/comments/A"]);

  fetcher.mockClear();
  const fallback = Panel.historySource(ctxOf(rows, { allRows: asRows() }));
  await fallback.adapter.fetch();
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual(["/comments/B"]);
});

it("13 부품 그대로: historyOnly 로 그려도 기존 HistoryPanel 이 그려지고 Panel.historySource 는 함수다", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", makeFetcher());
  const Panel = createGovSubsidyPanel(makeConfig());
  expect(typeof Panel.historySource).toBe("function");
  const props = { rows: asRows(govRow("A")), primaryRow: PRIMARY, isAdmin: true, onSaved: vi.fn(),
    adapter: { api: { currentUser: async () => ({ name: "검사" }) }, components: { MeetingsTab: () => null } } as unknown as SectionPanelProps["adapter"] };
  const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
  try {
    await act(async () => root.render(<Panel {...props} historyOnly />));
    expect(host.textContent).toContain("기존 상담 기록");
    expect(observedHistory.ids).toContain("A");
  } finally { await act(async () => root.unmount()); host.remove(); }
});

it("14 uploadImage 는 패널과 같은 규칙이다(uploadPath 로 file 을 paste_<시각>.<확장자> 로 올리고, 실패하면 같은 문구로 거절)", async () => {
  const upload = vi.fn<(url: string, init?: RequestInit) => Promise<FakeResponse>>(async () => (
    { ok: true, status: 200, json: async () => ({ success: true, data: { url: "/files/p.png" } }) }
  ));
  vi.stubGlobal("fetch", upload);
  const spec = createGovSubsidyPanel(makeConfig({ uploadPath: "/up" })).historySource(ctxOf(asRows(govRow("A"))));
  const uploadImage = must(spec.adapter.uploadImage, "uploadImage");
  await expect(uploadImage(new File(["x"], "그림.jpeg", { type: "image/jpeg" }))).resolves.toBe("/files/p.png");
  const [url, init] = must(upload.mock.calls[0], "업로드 호출");
  expect(url).toBe("/up");
  expect(init?.method).toBe("POST");
  const sent = (init?.body as FormData).get("file");
  expect(sent instanceof File ? sent.name : "").toMatch(/^paste_\d+\.jpeg$/);

  vi.stubGlobal("fetch", vi.fn<(url: string, init?: RequestInit) => Promise<FakeResponse>>(async () => (
    { ok: true, status: 200, json: async () => ({ success: false }) }
  )));
  await expect(uploadImage(new File(["x"], "그림.png"))).rejects.toThrow("이미지 업로드에 실패했습니다.");
});

it("15 행 없음 + createContract 있음(첫 글이 계약 줄을 만듦): createsOnFirstWrite 가 참이다", () => {
  const createContract = vi.fn<NonNullable<GovSubsidyPanelConfig["createContract"]>>(async () => "created-policy");
  const spec = createGovSubsidyPanel(makeConfig({ createContract })).historySource(ctxOf(asRows()));
  expect(spec.writable).toBe(true);
  expect(spec.createsOnFirstWrite).toBe(true);
  expect(createContract).toHaveBeenCalledTimes(0);
});

it("16 계약 줄은 있고 이력 줄 필터가 그 줄을 빼면(그 줄에 붙임) createsOnFirstWrite 가 거짓이다", () => {
  const createContract = vi.fn<NonNullable<GovSubsidyPanelConfig["createContract"]>>(async () => "created-policy");
  const Panel = createGovSubsidyPanel(makeConfig({ createContract, filterHistoryRows: () => [] }));
  const spec = Panel.historySource(ctxOf(asRows(govRow("P1"))));
  expect(spec.writable).toBe(true);
  expect(spec.createsOnFirstWrite).toBe(false);
});

it("17 이력 줄이 있으면(기존 줄에 씀) createsOnFirstWrite 가 참이 아니다", () => {
  const createContract = vi.fn<NonNullable<GovSubsidyPanelConfig["createContract"]>>(async () => "created-policy");
  const spec = createGovSubsidyPanel(makeConfig({ createContract })).historySource(ctxOf(asRows(govRow("A"), freeRow("B"))));
  expect(spec.writable).toBe(true);
  expect(spec.createsOnFirstWrite === true).toBe(false);
});

// NO.847: 통합 히스토리 탭이 관리자 권한을 예전 패널과 같은 규칙(`editable || 댓글 작성 가능`)으로 받도록 adminCanModify 를 싣는다.
it("18 panel 문(이력 줄 있음) + editable 거짓 + commentsReadOnly 없음이면 adminCanModify 가 참이다(하이브: 값 잠금·댓글 개방)", () => {
  const spec = createGovSubsidyPanel(makeConfig({ editable: false })).historySource(ctxOf(asRows(govRow("A"))));
  expect(spec.adminCanModify).toBe(true);
});

it("19 panel 문 + editable 참 + commentsReadOnly 참이면 adminCanModify 가 참이다(값은 고칠 수 있고 댓글만 막힘)", () => {
  const spec = createGovSubsidyPanel(makeConfig({ editable: true, commentsReadOnly: true })).historySource(ctxOf(asRows(govRow("A"))));
  expect(spec.writable).toBe(false);
  expect(spec.adminCanModify).toBe(true);
});

it("20 panel 문 + editable 거짓 + commentsReadOnly 참이면 adminCanModify 가 거짓이다(보기 전용 앱)", () => {
  const spec = createGovSubsidyPanel(makeConfig({ editable: false, commentsReadOnly: true })).historySource(ctxOf(asRows(govRow("A"))));
  expect(spec.writable).toBe(false);
  expect(spec.adminCanModify).toBe(false);
});

it("21 composer 문(이력 줄 없음 + createContract 있음)에서는 값이 규칙과 같이 참이다", () => {
  const createContract = vi.fn<NonNullable<GovSubsidyPanelConfig["createContract"]>>(async () => "created-policy");
  // 하이브 꼴: 값 잠금 + 댓글 개방.
  const commentsOnly = createGovSubsidyPanel(makeConfig({ editable: false, createContract })).historySource(ctxOf(asRows()));
  expect(commentsOnly.createsOnFirstWrite).toBe(true);
  expect(commentsOnly.adminCanModify).toBe(true);
  // 값 편집 가능 + 댓글 막힘 꼴: 값 편집이 참이라 첫 글 입력칸은 열린다.
  const valuesOnly = createGovSubsidyPanel(makeConfig({ editable: true, commentsReadOnly: true, createContract })).historySource(ctxOf(asRows()));
  expect(valuesOnly.createsOnFirstWrite).toBe(true);
  expect(valuesOnly.adminCanModify).toBe(true);
});

it("22 loadFailed 문(행을 못 불러옴)에는 adminCanModify 를 싣지 않는다", () => {
  const createContract = vi.fn<NonNullable<GovSubsidyPanelConfig["createContract"]>>(async () => "created-policy");
  const spec = createGovSubsidyPanel(makeConfig({ createContract })).historySource(ctxOf(asRows(), { rowsLoadFailed: true }));
  expect(spec.writable).toBe(false);
  expect(spec.adminCanModify).toBe(undefined);
});

it("23 막힌 문(이력 줄 없음 + editable 거짓 + commentsReadOnly 참)에는 adminCanModify 를 싣지 않는다", () => {
  const createContract = vi.fn<NonNullable<GovSubsidyPanelConfig["createContract"]>>(async () => "created-policy");
  const spec = createGovSubsidyPanel(makeConfig({ editable: false, commentsReadOnly: true, createContract })).historySource(ctxOf(asRows()));
  expect(spec.writable).toBe(false);
  expect(spec.adminCanModify).toBe(undefined);
});

// NO.847 리뷰 P1([치명:자료]): _id·사업자번호가 없는 연락처 전용(p:) 업체끼리 panelScope 가 충돌해 타 업체 계약 줄에 메모가 섞이던 결함 회귀 시험.
it("24 _id·사업자번호 없는 연락처 전용 업체 A·B 는 각각 자기 계약 줄을 만들고 기록이 섞이지 않는다", async () => {
  const fetcher = makeFetcher();
  vi.stubGlobal("fetch", fetcher);
  const createContract = vi.fn<NonNullable<GovSubsidyPanelConfig["createContract"]>>()
    .mockResolvedValueOnce("local-A")
    .mockResolvedValueOnce("local-B");
  const Panel = createGovSubsidyPanel(makeConfig({ createContract }));

  const rowA = { "02상호명": "A업체", "15사업자번호": "", "04연락처": "010-1111-1111" };
  const rowB = { "02상호명": "B업체", "15사업자번호": "", "04연락처": "010-2222-2222" };

  // 업체 A 첫 글 저장 후 목록 재조회(retireObservedCreation) 전에 모달을 닫은 상황.
  await Panel.historySource(ctxOf(asRows(), { primaryRow: rowA })).adapter.create({ text: "A 첫 메모" });
  // 이어서 다른 연락처 전용 업체 B 에 첫 글을 쓴다 — A 의 local-A 를 재사용하면 치명적 혼입.
  await Panel.historySource(ctxOf(asRows(), { primaryRow: rowB })).adapter.create({ text: "B 첫 메모" });

  expect(createContract).toHaveBeenCalledTimes(2);
  expect(createContract.mock.calls[0]?.[0]).toEqual(rowA);
  expect(createContract.mock.calls[1]?.[0]).toEqual(rowB);
  expect(writesOf(fetcher)).toEqual([
    { method: "POST", url: "/comments/local-A", body: { text: "A 첫 메모" } },
    { method: "POST", url: "/comments/local-B", body: { text: "B 첫 메모" } },
  ]);
});

it("25 _id·사업자번호·연락처가 모두 비어 있는 두 행은 전역 계약 생성 기록을 공유하지 않는다", async () => {
  const fetcher = makeFetcher();
  vi.stubGlobal("fetch", fetcher);
  const createContract = vi.fn<NonNullable<GovSubsidyPanelConfig["createContract"]>>()
    .mockResolvedValueOnce("anon-1")
    .mockResolvedValueOnce("anon-2");
  const Panel = createGovSubsidyPanel(makeConfig({ createContract }));

  await Panel.historySource(ctxOf(asRows(), { primaryRow: { "02상호명": "무명A" } })).adapter.create({ text: "메모1" });
  await Panel.historySource(ctxOf(asRows(), { primaryRow: { "02상호명": "무명B" } })).adapter.create({ text: "메모2" });

  expect(createContract).toHaveBeenCalledTimes(2);
  expect(writesOf(fetcher)).toEqual([
    { method: "POST", url: "/comments/anon-1", body: { text: "메모1" } },
    { method: "POST", url: "/comments/anon-2", body: { text: "메모2" } },
  ]);
});

it("25b 미식별 행에서 createContract 가 1회 실패해도 같은 spec 으로 재시도 저장에 성공한다", async () => {
  const fetcher = makeFetcher();
  vi.stubGlobal("fetch", fetcher);
  const createContract = vi.fn<NonNullable<GovSubsidyPanelConfig["createContract"]>>()
    .mockRejectedValueOnce(new Error("일시적 오류"))
    .mockResolvedValueOnce("anon-retry-ok");
  const spec = createGovSubsidyPanel(makeConfig({ createContract })).historySource(ctxOf(asRows(), { primaryRow: { "02상호명": "무명재시도" } }));

  await expect(spec.adapter.create({ text: "첫 시도" })).rejects.toThrow("일시적 오류");
  await spec.adapter.create({ text: "재시도" });

  expect(createContract).toHaveBeenCalledTimes(2);
  expect(writesOf(fetcher)).toEqual([{ method: "POST", url: "/comments/anon-retry-ok", body: { text: "재시도" } }]);
});

it("26 같은 연락처 전용 업체(하이픈 표기 차이 포함)의 동시 첫 글은 계약 줄을 하나만 만든다", async () => {
  const fetcher = makeFetcher();
  vi.stubGlobal("fetch", fetcher);
  let resolveCreate!: (id: string) => void;
  const createContract = vi.fn<NonNullable<GovSubsidyPanelConfig["createContract"]>>(
    () => new Promise<string>((r) => { resolveCreate = r; }),
  );
  const Panel = createGovSubsidyPanel(makeConfig({ createContract }));

  const p1 = Panel.historySource(ctxOf(asRows(), { primaryRow: { "04연락처": "010-3333-4444" } })).adapter.create({ text: "하나" });
  const p2 = Panel.historySource(ctxOf(asRows(), { primaryRow: { "03대표연락처": "01033334444" } })).adapter.create({ text: "둘" });
  resolveCreate("shared-phone-row");
  await Promise.all([p1, p2]);

  expect(createContract).toHaveBeenCalledTimes(1);
  expect(writesOf(fetcher)).toEqual([
    { method: "POST", url: "/comments/shared-phone-row", body: { text: "하나" } },
    { method: "POST", url: "/comments/shared-phone-row", body: { text: "둘" } },
  ]);
});
