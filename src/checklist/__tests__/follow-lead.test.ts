// 정책자금 질문지 3판 — 「아니오」가 여러 칸을 함께 적는 한 개 고르기, 이어지는 여러 개 고르기와 앞 질문 답(리드)의 맞춤.
import { describe, expect, it } from "vitest";
import {
  answersFromForm,
  applySharedValues,
  formForServer,
  formFromAnswers,
  isOptionSelected,
  mergeAnswersIntoForm,
  pickOne,
  toggleMany,
  type ChecklistForm,
} from "../form-state";
import { afterAnswer } from "../follow";
import type { ChecklistAnswers, ChecklistSaved, ChecklistShared } from "../types";
import { CERT, NOW, POLICY_V1, policyAnswersV1, questionOf } from "./specs";

const ARREARS = questionOf(POLICY_V1, "arrears");
const KIND = questionOf(POLICY_V1, "arrearsKind");
const HAS = questionOf(POLICY_V1, "hasLoan");
const [A_YES, A_NO] = ARREARS.options!;
const [NATIONAL, LOCAL, SOCIAL] = KIND.options!;
const CELLS = ["arrears.has", "arrears.nationalTax", "arrears.localTax", "arrears.socialIns"];
const AT = "2026-12-17T01:00:00.000Z";

const blank = () => formFromAnswers(POLICY_V1, null, NOW);
const withValues = (over: Record<string, string | null>): ChecklistForm => ({ ...blank(), values: { ...blank().values, ...over } });
const vals = (f: ChecklistForm) => CELLS.map((id) => f.values[id]);
/** 화면과 같은 길 — 단추를 누른 뒤 afterAnswer. */
const press = (f: ChecklistForm, opt = A_YES) => afterAnswer(POLICY_V1, pickOne(f, ARREARS, opt), ARREARS);
const tick = (f: ChecklistForm, opt = NATIONAL) => afterAnswer(POLICY_V1, toggleMany(f, KIND, opt), KIND);

function saved(f: ChecklistForm): ChecklistAnswers {
  const r = answersFromForm(POLICY_V1, f, NOW);
  if (!r.ok) throw new Error(JSON.stringify(r.fieldErrors));
  return r.answers;
}

describe("한 개 고르기 선택지가 켜졌는가 — set 의 모든 칸이 맞아야 켜진다", () => {
  it("「아니오」는 네 칸이 모두 「아니오」일 때만 켜진다", () => {
    const all = withValues({ "arrears.has": "no", "arrears.nationalTax": "no", "arrears.localTax": "no", "arrears.socialIns": "no" });
    expect(isOptionSelected(A_NO, all)).toBe(true);
    expect(isOptionSelected(A_YES, all)).toBe(false);
    // 앞 질문 칸만 「아니오」이고 세 칸이 비면 켜지지 않는다
    expect(isOptionSelected(A_NO, withValues({ "arrears.has": "no" }))).toBe(false);
  });

  it("기업인증이 지방세·4대보험료에만 「아니오」를 적어 두어도 「아니오」·「예」는 켜지지 않는다", () => {
    const cert = withValues({ "arrears.localTax": "no", "arrears.socialIns": "no" });
    expect(isOptionSelected(A_NO, cert)).toBe(false);
    expect(isOptionSelected(A_YES, cert)).toBe(false);
  });
});

describe("한 개 고르기를 누를 때 — 앞서 켜져 있던 선택지가 적은 칸만 비운다", () => {
  it("「아니오」를 누르면 네 칸이 모두 「아니오」가 되고, 다시 누르면 네 칸이 모두 빈칸이 된다", () => {
    const on = pickOne(blank(), ARREARS, A_NO);
    expect(vals(on)).toEqual(["no", "no", "no", "no"]);
    expect(vals(pickOne(on, ARREARS, A_NO))).toEqual([null, null, null, null]);
  });

  it("「아니오」에서 「예」로 바꾸면 「아니오」가 적은 세 칸이 비고 앞 질문 칸만 「예」다", () => {
    const f = pickOne(pickOne(blank(), ARREARS, A_NO), ARREARS, A_YES);
    expect(vals(f)).toEqual(["yes", null, null, null]);
  });

  it("아무것도 켜져 있지 않으면 「예」는 그 질문 자기 칸만 건드려, 기업인증이 적은 「아니오」가 남는다", () => {
    const cert = withValues({ "arrears.localTax": "no", "arrears.socialIns": "no" });
    expect(vals(pickOne(cert, ARREARS, A_YES))).toEqual(["yes", null, "no", "no"]);
    // 「예」를 다시 눌러 끄면 앞 질문 칸만 비고 나머지는 그대로
    expect(vals(pickOne(pickOne(cert, ARREARS, A_YES), ARREARS, A_YES))).toEqual([null, null, "no", "no"]);
  });

  it("기업인증의 「예」·「아니오」 한 칸짜리 선택은 전과 같다", () => {
    const wage = questionOf(CERT, "wage");
    const base = formFromAnswers(CERT, null, NOW);
    const yes = pickOne(base, wage, wage.options![0]);
    expect(yes.values["arrears.wage"]).toBe("yes");
    expect(pickOne(yes, wage, wage.options![1]).values["arrears.wage"]).toBe("no");
    expect(pickOne(yes, wage, wage.options![0]).values["arrears.wage"]).toBeNull();
    // 기업인증 폼의 다른 칸(지방세 「없음」)은 건드리지 않는다
    const tax = { ...base, values: { ...base.values, "arrears.localTax": "no", "arrears.socialIns": "no" } };
    expect(pickOne(tax, wage, wage.options![0]).values["arrears.localTax"]).toBe("no");
  });
});

describe("이어지는 여러 개 고르기(keepOthers) — 켜고 꺼도 다른 칸을 지우지 않는다", () => {
  it("국세를 켜도 기업인증이 적은 지방세·4대보험료의 「아니오」가 남는다", () => {
    const f = tick(press(withValues({ "arrears.localTax": "no", "arrears.socialIns": "no" })));
    expect(vals(f)).toEqual(["yes", "yes", "no", "no"]);
    expect(isOptionSelected(NATIONAL, f)).toBe(true);
    expect(isOptionSelected(LOCAL, f)).toBe(false);
  });

  it("켠 칸을 꺼도 다른 칸은 그대로다", () => {
    let f = tick(tick(press(blank()), NATIONAL), SOCIAL);
    f = { ...f, values: { ...f.values, "arrears.localTax": "no" } };
    expect(vals(tick(f, NATIONAL))).toEqual(["yes", null, "no", "yes"]);
  });

  it("keepOthers 가 없는 질문에서는 전과 같이 다른 칸을 비운다", () => {
    const old = JSON.parse(JSON.stringify(POLICY_V1)) as typeof POLICY_V1;
    delete questionOf(old, "arrearsKind").keepOthers;
    const oldKind = questionOf(old, "arrearsKind");
    const f0 = { ...blank(), values: { ...blank().values, "arrears.has": "yes", "arrears.localTax": "no" } };
    expect(vals(toggleMany(f0, oldKind, oldKind.options![0]))).toEqual(["yes", "yes", null, null]);
  });

  it("기업인증의 켜기(keepOthers 없음)는 전과 같다", () => {
    const tax = questionOf(CERT, "tax");
    const base = formFromAnswers(CERT, null, NOW);
    let f = toggleMany(base, tax, tax.options![2]);
    expect([f.values["arrears.localTax"], f.values["arrears.socialIns"]]).toEqual(["no", "no"]);
    f = toggleMany(f, tax, tax.options![0]);
    expect([f.values["arrears.localTax"], f.values["arrears.socialIns"]]).toEqual(["yes", null]);
  });
});

describe("저장 — 숨은 질문의 칸을 지우지 않고, 앞 질문이 「아니오」일 때만 「예」를 비운다", () => {
  it("「아니오」를 저장하면 세 칸의 「아니오」가 그대로 실린다", () => {
    const f = press(blank(), A_NO);
    expect(f.values["arrears.has"]).toBe("no");
    const out = saved(f).values;
    expect(CELLS.map((id) => out[id])).toEqual(["no", "no", "no", "no"]);
  });

  it("앞 질문이 비어 있어도 기업인증의 「아니오」는 저장에서 지워지지 않는다", () => {
    const out = saved(withValues({ "arrears.localTax": "no", "arrears.socialIns": "no" })).values;
    expect(CELLS.map((id) => out[id])).toEqual([null, null, "no", "no"]);
  });

  it("보이는 동안(「예」)에는 켠 칸과 다른 칸이 모두 그대로 실린다", () => {
    const f = tick(press(withValues({ "arrears.socialIns": "no" })), LOCAL);
    expect(CELLS.map((id) => saved(f).values[id])).toEqual(["yes", null, "yes", "no"]);
  });

  it("「예」를 다시 눌러 끄면 앞 질문만 비고 켜 둔 체크는 숨은 채 남아 저장된다 — 「예」를 다시 누르면 그대로 보인다(승인 시안)", () => {
    let f = tick(tick(press(withValues({ "arrears.socialIns": "no" })), LOCAL), NATIONAL);
    f = pickOne(f, ARREARS, A_YES);
    expect(f.values["arrears.has"]).toBeNull();
    f = afterAnswer(POLICY_V1, f, ARREARS);
    expect(vals(f)).toEqual([null, "yes", "yes", "no"]);
    expect(CELLS.map((id) => saved(f).values[id])).toEqual([null, "yes", "yes", "no"]);
    expect(vals(press(f))).toEqual(["yes", "yes", "yes", "no"]);
    const unk = afterAnswer(POLICY_V1, pickOne(press(withValues({ "arrears.localTax": "unknown" })), ARREARS, A_YES), ARREARS);
    expect(vals(unk)).toEqual([null, null, "unknown", null]);
  });

  it("「예」→ 국세 켜기 → 「아니오」로 바꾸면 세 칸이 모두 「아니오」다", () => {
    const f = press(tick(press(blank())), A_NO);
    expect(vals(f)).toEqual(["no", "no", "no", "no"]);
  });

  it("앞 질문이 「아니오」인데 켜진 「예」가 남아 있는 폼(초안·사진 채우기)은 저장에서 「예」만 비운다", () => {
    const stale = withValues({ "arrears.has": "no", "arrears.localTax": "yes", "arrears.socialIns": "no", "arrears.nationalTax": "unknown" });
    const out = saved(stale).values;
    expect(CELLS.map((id) => out[id])).toEqual(["no", "unknown", null, "no"]);
    // 앞 질문이 비어 있으면 승인 시안처럼 그대로 싣는다(기업인증과 함께 쓰는 답이 지워지지 않게)
    expect(saved(withValues({ "arrears.localTax": "yes" })).values["arrears.localTax"]).toBe("yes");
  });

  it("「없음」(alone)이 같은 칸에 「아니오」를 적는 질문지에서도 숨은 질문의 「아니오」는 저장에서 지워지지 않는다", () => {
    // 이어지는 질문에 「없음」(alone)이 있는 모양 — 「예」로 치는 값은 보통 선택지가 적는 값뿐이다
    const spec = JSON.parse(JSON.stringify(POLICY_V1)) as typeof POLICY_V1;
    const kind = spec.groups.flatMap((g) => g.questions).find((q) => q.id === "arrearsKind")!;
    kind.options = [
      ...kind.options!,
      { label: "없음", alone: true, set: { "arrears.nationalTax": "no", "arrears.localTax": "no", "arrears.socialIns": "no" } },
    ];
    const base = formFromAnswers(spec, null, NOW);
    const f = { ...base, values: { ...base.values, "arrears.has": "no", "arrears.nationalTax": "no", "arrears.localTax": "yes", "arrears.socialIns": "no" } };
    const r = answersFromForm(spec, f, NOW);
    expect(r.ok && CELLS.map((id) => r.answers.values[id])).toEqual(["no", "no", null, "no"]);
  });

  it("저장한 답을 폼으로 되돌려 다시 꺼내면 같은 답이고, 지금 폼과도 같은 답이다", () => {
    const f = press(tick(press(blank())), A_NO);
    const a = saved(f);
    expect(saved(formFromAnswers(POLICY_V1, a, NOW))).toEqual(a);
    const stale = withValues({ "arrears.localTax": "yes", "arrears.socialIns": "no" });
    expect(saved(formFromAnswers(POLICY_V1, saved(stale), NOW))).toEqual(saved(stale));
  });
});

describe("함께 받는 값(alsoAccept)과 다른 질문이 적는 값은 받는다", () => {
  it("기업인증의 「모름」이 적힌 답도 지우지 않는다", () => {
    const f = formFromAnswers(POLICY_V1, policyAnswersV1({ values: { "arrears.localTax": "unknown", "arrears.socialIns": "no" } }), NOW);
    expect(vals(f)).toEqual([null, null, "unknown", "no"]);
    expect(isOptionSelected(LOCAL, f)).toBe(false);
    expect(answersFromForm(POLICY_V1, f, NOW).ok).toBe(true);
  });

  it("다른 질문(「아니오」)이 적는 「아니오」도 받는다", () => {
    const f = formFromAnswers(POLICY_V1, policyAnswersV1({ values: { "arrears.nationalTax": "no" } }), NOW);
    expect(f.values["arrears.nationalTax"]).toBe("no");
  });

  it("받지 않기로 한 글자는 비운다 — 다른 칸의 「모름」, 어디에도 없는 값", () => {
    const f = formFromAnswers(POLICY_V1, policyAnswersV1({ values: { "credit.overdue": "unknown", "arrears.localTax": "past", "loan.has": "unknown" } }), NOW);
    expect([f.values["credit.overdue"], f.values["arrears.localTax"], f.values["loan.has"]]).toEqual([null, null, null]);
  });

  it("함께 쓰는 칸에서 오는 「모름」도 덮는다", () => {
    const f = applySharedValues(POLICY_V1, blank(), { values: { "arrears.localTax": "unknown" }, at: AT });
    expect(f.values["arrears.localTax"]).toBe("unknown");
  });
});

describe("함께 쓰는 칸이 바뀌면 앞 질문 답을 맞춘다 — 값이 실제로 바뀔 때만", () => {
  const shared = (values: Record<string, string | null>) => ({ values, at: AT });

  it("4대보험료가 「예」로 오면 앞 질문이 「예」가 되고 그 칸이 켜진다", () => {
    const f = applySharedValues(POLICY_V1, blank(), shared({ "arrears.socialIns": "yes", "arrears.localTax": null }));
    expect(vals(f)).toEqual(["yes", null, null, "yes"]);
    expect(isOptionSelected(SOCIAL, f)).toBe(true);
  });

  it("「아니오」 세 칸이 모두 채워지면 앞 질문이 「아니오」가 된다", () => {
    const f = applySharedValues(POLICY_V1, withValues({ "arrears.nationalTax": "no" }), shared({ "arrears.localTax": "no", "arrears.socialIns": "no" }));
    expect(vals(f)).toEqual(["no", "no", "no", "no"]);
    expect(isOptionSelected(A_NO, f)).toBe(true);
  });

  it("국세가 비어 있으면 지방세·4대보험료가 「아니오」여도 앞 질문은 「아니오」가 되지 않고 비어 있다", () => {
    const f = applySharedValues(POLICY_V1, withValues({ "arrears.has": "yes" }), shared({ "arrears.localTax": "no", "arrears.socialIns": "no" }));
    expect(vals(f)).toEqual([null, null, "no", "no"]);
  });

  it("「아니오」였던 답에 지방세 「예」가 오면 앞 질문이 「예」로 바뀐다", () => {
    const f = applySharedValues(POLICY_V1, pickOne(blank(), ARREARS, A_NO), shared({ "arrears.localTax": "yes" }));
    expect(vals(f)).toEqual(["yes", "no", "yes", "no"]);
  });

  it("지방세 「예」가 「아니오」로 돌아와도 같은 규칙이다 — 켜진 칸이 없고 세 칸이 모두 「아니오」면 「아니오」", () => {
    const base = withValues({ "arrears.has": "yes", "arrears.nationalTax": "no", "arrears.localTax": "yes", "arrears.socialIns": "no" });
    expect(applySharedValues(POLICY_V1, base, shared({ "arrears.localTax": "no" })).values["arrears.has"]).toBe("no");
  });

  it("바뀐 칸이 없으면 같은 폼이다 — 사용자가 눌러 둔 「예」를 건드리지 않는다", () => {
    const f = press(withValues({ "arrears.socialIns": "no" }));
    expect(f.values["arrears.has"]).toBe("yes");
    const same = applySharedValues(POLICY_V1, f, shared({ "arrears.socialIns": "no" }));
    expect(same).toBe(f);
  });

  it("이어지는 질문과 상관없는 칸만 바뀌면 앞 질문 답은 그대로다", () => {
    const f = press(blank());
    const out = applySharedValues(POLICY_V1, f, shared({ "loan.has": "no" }));
    expect(out.values["loan.has"]).toBe("no");
    expect(out.values["arrears.has"]).toBe("yes");
  });

  it("기업인증 질문지는 앞 질문 맞춤을 하지 않는다", () => {
    const f = formFromAnswers(CERT, null, NOW);
    const out = applySharedValues(CERT, f, shared({ "arrears.localTax": "yes" }));
    expect(out.values).toEqual({ ...f.values, "arrears.localTax": "yes" });
  });
});

describe("저장 기록을 다시 열 때 — 서버가 덮어 준 함께 쓰는 칸에 앞 질문 답을 맞춘다", () => {
  /** 서버가 주는 모양 — 저장한 답 위에 다른 체크리스트가 나중에 적은 칸만 덮여 있다. */
  function opened(f: ChecklistForm, over: Record<string, string | null> | null): ChecklistForm {
    const answers = saved(f);
    const record = { answers: { ...answers, values: { ...answers.values, ...(over ?? {}) } }, savedAt: AT, savedBy: "가짜영업" } as ChecklistSaved;
    const shared: ChecklistShared | null = over ? { values: over, at: AT } : null;
    return formForServer(POLICY_V1, record, shared, NOW);
  }

  it("「아니오」로 저장한 뒤 기업인증이 4대보험료 「예」를 적으면 「예」로 열리고, 그대로 저장해도 그 답이 남는다", () => {
    const f = opened(pickOne(blank(), ARREARS, A_NO), { "arrears.socialIns": "yes" });
    expect(vals(f)).toEqual(["yes", "no", "no", "yes"]);
    expect(isOptionSelected(A_YES, f)).toBe(true);
    expect(saved(f).values["arrears.socialIns"]).toBe("yes");
  });

  it("「예」와 4대보험료로 저장한 뒤 기업인증이 「없음」을 적으면 「예」가 혼자 남지 않는다", () => {
    const f = opened(tick(press(blank()), SOCIAL), { "arrears.localTax": "no", "arrears.socialIns": "no" });
    expect(vals(f)).toEqual([null, null, "no", "no"]);
  });

  it("함께 쓰는 칸이 바뀌지 않았으면 저장한 답 그대로 연다 — 「예」만 누르고 저장한 답도 남는다", () => {
    expect(vals(opened(press(blank()), null))).toEqual(["yes", null, null, null]);
  });

  it("「예」로 저장한 뒤 기업인증이 체납 답을 지우기만 해 켜진 칸이 없으면 「예」도 비워 다시 묻는다(승인 시안 follow())", () => {
    const f = opened(tick(press(blank()), LOCAL), { "arrears.localTax": null });
    expect(vals(f)).toEqual([null, null, null, null]);
    expect(isOptionSelected(A_YES, f)).toBe(false);
    // 다른 체크가 남아 있으면 「예」도 남는다
    const two = opened(tick(tick(press(blank()), LOCAL), NATIONAL), { "arrears.localTax": null });
    expect(vals(two)).toEqual(["yes", "yes", null, null]);
  });

  it("「아니오」로 저장한 뒤 기업인증이 답을 지우면 「아니오」도 비워 다시 묻는다", () => {
    const f = opened(pickOne(blank(), ARREARS, A_NO), { "arrears.localTax": null });
    expect(vals(f)).toEqual([null, "no", null, "no"]);
  });

  it("저장 기록이 없으면 함께 쓰는 칸만 골라 둔다", () => {
    expect(vals(formForServer(POLICY_V1, null, { values: { "arrears.localTax": "yes" }, at: AT }, NOW))).toEqual(["yes", null, "yes", null]);
    expect(formForServer(POLICY_V1, null, null, NOW)).toEqual(blank());
  });
});

describe("사진·파일로 채우기는 서버가 준 앞 질문 답을 그대로 쓴다", () => {
  it("파일이 「예」와 켠 칸을 함께 주면 그대로 들어가 저장된다", () => {
    const file = policyAnswersV1({ values: { "arrears.has": "yes", "arrears.socialIns": "yes", "arrears.nationalTax": "no" } });
    const after = mergeAnswersIntoForm(POLICY_V1, withValues({ "arrears.has": "no" }), file, NOW);
    // 앞 질문 · 이어지는 질문 모두 파일 것으로 바뀐다(질문 단위)
    expect(vals(after)).toEqual(["yes", "no", null, "yes"]);
    expect(CELLS.map((id) => saved(after).values[id])).toEqual(["yes", "no", null, "yes"]);
  });

  it("「아니오」를 고른 폼에 파일이 「예」만 주면 「아니오」가 함께 적은 세 칸은 비운다", () => {
    const after = mergeAnswersIntoForm(POLICY_V1, pickOne(blank(), ARREARS, A_NO), policyAnswersV1({ values: { "arrears.has": "yes" } }), NOW);
    expect(vals(after)).toEqual(["yes", null, null, null]);
  });

  it("「예」와 고른 칸이 있는 폼에 파일이 같은 「예」만 주면 고른 칸을 지우지 않는다", () => {
    const before = tick(press(blank()), LOCAL);
    const after = mergeAnswersIntoForm(POLICY_V1, before, policyAnswersV1({ values: { "arrears.has": "yes" } }), NOW);
    expect(vals(after)).toEqual(["yes", null, "yes", null]);
  });

  it("파일이 줄만 주고 앞 질문 답을 안 주면 줄은 숨은 채로 남는다", () => {
    const file = policyAnswersV1({ rows: { loans: [{ place: "bank", borrowed: 100, left: 50, borrowedAt: "2024" }] } });
    const after = mergeAnswersIntoForm(POLICY_V1, blank(), file, NOW);
    expect(after.rows?.loans).toHaveLength(1);
    expect(after.values[HAS.cells[0]]).toBeNull();
    expect(saved(after).rows).toEqual({ loans: [] });
  });
});
