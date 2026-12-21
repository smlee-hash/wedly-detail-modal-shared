import { afterEach, describe, expect, it, vi } from "vitest";
import { createChecklistClient, type ChecklistClientOptions } from "../client";
import { clearAllDrafts, readDraft, restoreDecision, saveDraft, type ChecklistDraft } from "../draft";
import { formFromAnswers } from "../form-state";
import { CHECKLIST_KIND_CONFIG } from "../kinds";
import { CERT, NOW, POLICY_V1, certSaved, policyAnswersV1, policySavedV1 } from "./specs";

const ROW = { bizno: "1234567890", "02상호명": "예시상사" };
const AT = "2026-12-16T14:05:00.000Z";
const SHARED = { values: { "arrears.localTax": "yes", "arrears.socialIns": "no" }, at: AT };

function clientWith(api: string, body: unknown, status = 200, options: Partial<ChecklistClientOptions> = {}) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    }),
  );
  const client = createChecklistClient({ api, biznoOfRow: (row) => (typeof row.bizno === "string" ? row.bizno : ""), ...options });
  return { client, calls, sent: () => JSON.parse(String(calls[0].init.body)) as Record<string, unknown> };
}

afterEach(() => {
  vi.unstubAllGlobals();
  clearAllDrafts();
});

describe("불러오기", () => {
  it("정책자금 주소로 묻고 질문지·저장 기록을 돌려준다", async () => {
    const saved = policySavedV1();
    const { client, calls } = clientWith("/api/consult-checklist/policy-fund", { ok: true, spec: POLICY_V1, saved });
    expect(await client.loadChecklist(ROW)).toEqual({ ok: true, spec: POLICY_V1, saved });
    expect(calls[0].url).toBe("/api/consult-checklist/policy-fund?bizno=1234567890");
  });

  it("함께 쓰는 칸은 모양이 맞을 때만 담는다", async () => {
    const good = clientWith("/api/cert-checklist", { ok: true, spec: CERT, saved: null, shared: SHARED });
    expect(await good.client.loadChecklist(ROW)).toEqual({ ok: true, spec: CERT, saved: null, shared: SHARED });
    const bad = clientWith("/api/cert-checklist", { ok: true, spec: CERT, saved: null, shared: { at: 1 } });
    expect(await bad.client.loadChecklist(ROW)).toEqual({ ok: true, spec: CERT, saved: null });
  });

  it("사업자번호가 없으면 서버에 묻지 않는다", async () => {
    const { client, calls } = clientWith("/api/cert-checklist", {});
    expect(await client.loadChecklist({})).toMatchObject({ ok: false });
    expect(calls).toHaveLength(0);
  });
});

describe("저장", () => {
  it("함께 쓰는 칸의 시각은 건넸을 때만 보낸다(null 도 보낸다)", async () => {
    const answers = policyAnswersV1();
    const ok = { ok: true, saved: policySavedV1() };
    const a = clientWith("/api/consult-checklist/policy-fund", ok);
    await a.client.saveChecklist(ROW, answers, null, null, null);
    expect(a.sent()).toEqual({ bizno: "1234567890", answers, baseSavedAt: null, baseSharedAt: null });
    const b = clientWith("/api/consult-checklist/policy-fund", ok);
    await b.client.saveChecklist(ROW, answers, "사진.jpg", AT, AT);
    expect(b.sent()).toEqual({ bizno: "1234567890", answers, baseSavedAt: AT, baseSharedAt: AT, fileName: "사진.jpg" });
    const c = clientWith("/api/cert-checklist", { ok: true, saved: certSaved() });
    await c.client.saveChecklist(ROW, answers, null, null);
    expect("baseSharedAt" in c.sent()).toBe(false);
  });

  it("그 사이 바뀌었으면 새 저장 기록과 함께 쓰는 칸을 돌려준다", async () => {
    const saved = policySavedV1();
    const both = clientWith("/x", { ok: false, code: "CHECKLIST_CHANGED", error: "바뀜", saved, shared: SHARED }, 409);
    expect(await both.client.saveChecklist(ROW, policyAnswersV1(), null, null, null)).toEqual({
      ok: false,
      message: "바뀜",
      code: "CHECKLIST_CHANGED",
      saved,
      shared: SHARED,
    });
    const none = clientWith("/x", { ok: false, code: "CHECKLIST_CHANGED", error: "바뀜", saved: null }, 409);
    expect(await none.client.saveChecklist(ROW, policyAnswersV1(), null, null, null)).toEqual({
      ok: false,
      message: "바뀜",
      code: "CHECKLIST_CHANGED",
      saved: null,
    });
  });
});

describe("파일 읽기·문서", () => {
  it("주소 뒤에 read·pdf 를 붙인다", async () => {
    const read = clientWith("/api/consult-checklist/policy-fund", { ok: true, answers: policyAnswersV1() });
    expect(await read.client.readChecklistFile(ROW, "QUJD")).toEqual({ ok: true, answers: policyAnswersV1() });
    expect(read.calls[0].url).toBe("/api/consult-checklist/policy-fund/read");
    const pdf = clientWith("/api/consult-checklist/policy-fund", { ok: false, error: "못 만듦" }, 502);
    expect(await pdf.client.fetchChecklistSheet(ROW, null, undefined, "pdf")).toEqual({ ok: false, message: "못 만듦" });
    expect(pdf.calls[0].url).toBe("/api/consult-checklist/policy-fund/pdf");
  });
});

describe("임시 저장 — 함께 쓰는 칸의 시각", () => {
  const draft = (over: Partial<ChecklistDraft> = {}): ChecklistDraft => ({
    specVersion: POLICY_V1.version,
    form: formFromAnswers(POLICY_V1, null, NOW),
    saved: null,
    fileName: null,
    ...over,
  });

  it("적은 시각이 같으면 되살리고, 달라졌으면 충돌이다", () => {
    expect(restoreDecision(draft({ sharedAt: AT }), null, AT).kind).toBe("same");
    expect(restoreDecision(draft(), null, null).kind).toBe("same");
    expect(restoreDecision(draft(), null).kind).toBe("same");
    expect(restoreDecision(draft(), null, AT).kind).toBe("conflict");
    expect(restoreDecision(draft({ sharedAt: AT }), null, null).kind).toBe("conflict");
    expect(restoreDecision(null, null, AT).kind).toBe("none");
  });

  it("보관했다 꺼내도 그대로다", () => {
    const d = draft({ sharedAt: AT });
    saveDraft("k", d);
    expect(readDraft("k", POLICY_V1.version)).toEqual(d);
  });
});

describe("업체를 줄 번호로 정하고 응답 봉투가 다른 앱(ERP)", () => {
  const API = "/api/consult-checklist/policy-fund";
  const ERP: Partial<ChecklistClientOptions> = {
    companyKey: { name: "entryId", of: (row) => (typeof row._id === "string" ? row._id : ""), missing: "업체 정보를 찾지 못했습니다." },
    unwrap: ({ success, data, error }) => ({
      ok: success === true,
      ...(data as Record<string, unknown> | undefined),
      ...(error as Record<string, unknown> | undefined),
      error,
    }),
  };
  const ENTRY = { _id: "gov 1", bizno: "1234567890" };

  it("주소와 본문에 사업자번호 대신 줄 번호만 싣는다", async () => {
    const saved = policySavedV1();
    const load = clientWith(API, { success: true, data: { spec: POLICY_V1, saved, shared: SHARED } }, 200, ERP);
    expect(await load.client.loadChecklist(ENTRY)).toEqual({ ok: true, spec: POLICY_V1, saved, shared: SHARED });
    expect(load.calls[0].url).toBe(`${API}?entryId=gov%201`);
    const save = clientWith(API, { success: true, data: { saved } }, 200, ERP);
    expect(await save.client.saveChecklist(ENTRY, policyAnswersV1(), null, null, null)).toEqual({ ok: true, saved });
    expect(save.sent()).toEqual({ entryId: "gov 1", answers: policyAnswersV1(), baseSavedAt: null, baseSharedAt: null });
    const read = clientWith(API, { success: true, data: { answers: policyAnswersV1() } }, 200, ERP);
    expect(await read.client.readChecklistFile(ENTRY, "AAAA")).toEqual({ ok: true, answers: policyAnswersV1() });
    expect(read.sent()).toEqual({ entryId: "gov 1", base64: "AAAA" });
  });

  it("실패 글·충돌의 저장 기록도 봉투에서 꺼낸다", async () => {
    const saved = policySavedV1();
    const error = { code: "CHECKLIST_CHANGED", message: "그 사이 바뀜", saved, shared: SHARED };
    const changed = clientWith(API, { success: false, error }, 409, ERP);
    expect(await changed.client.saveChecklist(ENTRY, policyAnswersV1(), null, null, null)).toEqual({
      ok: false,
      message: "그 사이 바뀜",
      code: "CHECKLIST_CHANGED",
      saved,
      shared: SHARED,
    });
    const sheet = clientWith(API, { success: false, error: { code: "X", message: "문서 실패" } }, 502, ERP);
    expect(await sheet.client.fetchChecklistSheet(ENTRY, null, undefined, "pdf")).toEqual({ ok: false, message: "문서 실패" });
  });

  it("줄 번호가 없으면 그 앱의 글로 막고 서버에 묻지 않는다", async () => {
    const none = clientWith(API, {}, 200, ERP);
    expect(await none.client.loadChecklist({ bizno: "1234567890" })).toEqual({ ok: false, message: "업체 정보를 찾지 못했습니다." });
    expect(none.calls).toHaveLength(0);
  });
});

it("종류별 이름표·단추 글", () => {
  expect(CHECKLIST_KIND_CONFIG.cert).toEqual({
    kind: "cert",
    title: "기업인증제도 체크리스트",
    tone: "accent",
    size: "normal",
    saveLabel: "저장하고 리포트 만들기",
    savedMessage: "저장했습니다. 기업인증 리포트는 2분쯤 뒤 첨부 파일에 붙습니다.",
    pdfName: "기업인증 질문 리스트",
    fill: "replace",
    dialog: "classic",
  });
  expect(CHECKLIST_KIND_CONFIG["policy-fund"]).toEqual({
    kind: "policy-fund",
    title: "정책자금 체크리스트",
    tone: "navy",
    size: "large",
    saveLabel: "저장",
    savedMessage: "저장했습니다.",
    pdfName: "정책자금 체크리스트",
    fill: "merge",
    dialog: "preview",
  });
});
