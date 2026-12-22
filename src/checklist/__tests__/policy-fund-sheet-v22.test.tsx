// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PolicyFundSheetView, isPolicyFundSheetV22 } from "../PolicyFundSheetView";
import { answersFromForm, formFromAnswers, type ChecklistForm } from "../form-state";
import { panelStyles } from "../panel-styles";
import type { QuestionCtx } from "../ChecklistRows";
import type { ChecklistSpec } from "../types";

const FULL_V22_SPEC: ChecklistSpec = {
  kind: "policy-fund",
  version: "policy-fund-v2.2",
  title: "정책자금 체크리스트",
  header: [
    { id: "staff", label: "사무장" },
    { id: "contactName", label: "성명" },
    { id: "position", label: "직책" },
    { id: "phone", label: "연락처" },
  ],
  groups: [
    {
      id: "loan",
      title: "정책자금 · 빌린 돈 전체 목록 (기대출 · 담보 · 금리)",
      questions: [
        {
          id: "hasLoan",
          no: 1,
          say: "지금 갚고 있는 대출(빌린 돈)이 있나요?",
          bold: [],
          type: "one",
          cells: ["loan.has"],
          options: [
            { label: "있음", set: { "loan.has": "yes" } },
            { label: "없음", set: { "loan.has": "no" } },
            { label: "모름", set: { "loan.has": "unknown" } },
          ],
        },
        {
          id: "loanCount",
          no: 1,
          say: "총 대출 건수 (선택)",
          bold: [],
          type: "int",
          cells: ["loan.count"],
          after: "건",
          min: 1,
          max: 99,
          when: { cell: "loan.has", value: "yes" },
        },
        {
          id: "loans",
          no: 2,
          say: "있는 대출을 아래 표에 한 줄씩 모두 적어 주세요.",
          bold: [],
          type: "rows",
          cells: [],
          list: "loans",
          rowLabel: "대출",
          addLabel: "대출 추가",
          blankRows: 1,
          maxRows: 50,
          fields: [
            { id: "who", say: "명의", type: "one", options: [{ label: "대표님", value: "owner" }, { label: "회사", value: "company" }] },
            { id: "lender", say: "어디서 빌렸나요?", type: "text", hint: "예: 국민은행" },
            {
              id: "agency",
              say: "나라돈(정책기관 · 해당 시)",
              type: "one",
              options: [
                { label: "일반 은행·캐피탈", value: "bank" },
                { label: "신보", value: "kodit" },
                { label: "기보", value: "kibo" },
                { label: "지역신보", value: "creditFoundation" },
                { label: "중진공", value: "kosmes" },
                { label: "소진공", value: "semas" },
                { label: "그 밖·모름", value: "other" },
              ],
            },
            { id: "borrowedAt", say: "언제 빌렸나요? (년·월)", type: "month" },
            { id: "borrowed", say: "얼마를 빌렸나요? (최초)", type: "int", after: "만원", min: 0, max: 99999999, options: [{ label: "모름", value: "unknown" }] },
            { id: "left", say: "지금 남은 금액 (알면 적기)", type: "int", after: "만원", min: 0, max: 99999999, options: [{ label: "거의 그대로", value: "same" }, { label: "모름", value: "unknown" }] },
            {
              id: "nature",
              say: "대출 성격 (중복 가능)",
              type: "many",
              options: [
                { label: "신용·보증", value: "credit" },
                { label: "담보", value: "collateral" },
                { label: "시설·설비", value: "facility" },
                { label: "카드·할부", value: "card" },
                { label: "모름", value: "unknown", alone: true },
              ],
            },
            { id: "rate7", say: "연이자 7% 이상인가요?", type: "one", options: [{ label: "7% 이상", value: "gte7" }, { label: "7% 미만", value: "lt7" }, { label: "모름", value: "unknown" }] },
          ],
        },
      ],
    },
    {
      id: "credit",
      title: "정책자금 · 못 갚은 돈 · 신용 · 세금",
      questions: [
        {
          id: "overdue",
          no: 1,
          say: "대출·카드값 연체(못 갚은 적)가 있나요?",
          bold: [],
          type: "one",
          cells: ["credit.overdue"],
          options: [
            { label: "현재 연체 중", set: { "credit.overdue": "current" } },
            { label: "과거에 있었음(해소)", set: { "credit.overdue": "past" } },
            { label: "없음", set: { "credit.overdue": "no" } },
            { label: "모름", set: { "credit.overdue": "unknown" } },
          ],
        },
        {
          id: "nationalTax",
          no: 2,
          say: "국세(부가세·소득세·법인세)가 밀려 있나요?",
          bold: [],
          type: "one",
          cells: ["arrears.nationalTax"],
          options: [
            { label: "예", set: { "arrears.nationalTax": "yes" } },
            { label: "아니요", set: { "arrears.nationalTax": "no" } },
            { label: "모름", set: { "arrears.nationalTax": "unknown" } },
          ],
        },
        {
          id: "guarantee",
          no: 3,
          say: "나라 돈·보증 연체나 대신 갚아 준 적 있나요?",
          bold: [],
          type: "one",
          cells: ["credit.guaranteeTrouble"],
          options: [
            { label: "예", set: { "credit.guaranteeTrouble": "yes" } },
            { label: "아니요", set: { "credit.guaranteeTrouble": "no" } },
            { label: "모름", set: { "credit.guaranteeTrouble": "unknown" } },
          ],
        },
        {
          id: "score",
          no: 4,
          say: "대표님 신용점수가 몇 점인가요?",
          bold: [],
          type: "int",
          cells: ["credit.score"],
          after: "점",
          min: 0,
          max: 1000,
          unknown: "모름",
          options: [
            { label: "920점↑(상)", set: { "credit.score": "band_920_up" } },
            { label: "745~919점(중상)", set: { "credit.score": "band_745_919" } },
            { label: "710~744점(중하)", set: { "credit.score": "band_710_744" } },
            { label: "710점 미만(하)", set: { "credit.score": "band_under_710" } },
            { label: "모름", set: { "credit.score": "unknown" } },
          ],
        },
        {
          id: "tax",
          no: 5,
          say: "지방세나 4대보험료가 밀려 있나요?",
          bold: [],
          type: "many",
          cells: ["arrears.localTax", "arrears.socialIns"],
          options: [
            { label: "지방세 밀림", set: { "arrears.localTax": "yes" } },
            { label: "4대보험료 밀림", set: { "arrears.socialIns": "yes" } },
            { label: "없음", alone: true, set: { "arrears.localTax": "no", "arrears.socialIns": "no" } },
            { label: "모름", alone: true, set: { "arrears.localTax": "unknown", "arrears.socialIns": "unknown" } },
          ],
        },
      ],
    },
    {
      id: "matching",
      title: "정책자금 · 맞춤 자금 매칭 (서류 외 추가 확인)",
      questions: [
        {
          id: "purpose",
          no: 1,
          say: "필요한 자금 용도 (중복 가능)",
          bold: [],
          type: "many",
          cells: ["match.purposeWorking", "match.purposeFacility", "match.purposeRefi", "match.purposeEmergency"],
          options: [
            { label: "운영자금(운전)", set: { "match.purposeWorking": "yes" } },
            { label: "기계·설비·공장(시설)", set: { "match.purposeFacility": "yes" } },
            { label: "고금리 대환", set: { "match.purposeRefi": "yes" } },
            { label: "매출급감·피해(긴급)", set: { "match.purposeEmergency": "yes" } },
          ],
        },
        {
          id: "ownedProperty",
          no: 2,
          say: "담보 가능한 부동산·공장(자가)",
          bold: [],
          type: "one",
          cells: ["match.ownedProperty"],
          options: [
            { label: "있음", set: { "match.ownedProperty": "yes" } },
            { label: "없음", set: { "match.ownedProperty": "no" } },
            { label: "모름", set: { "match.ownedProperty": "unknown" } },
          ],
        },
        {
          id: "ownerPref",
          no: 3,
          say: "대표자 전용·우대 조건 (중복 가능)",
          bold: [],
          type: "many",
          cells: ["match.ownerYouth", "match.ownerFemale", "match.ownerDisabled"],
          options: [
            { label: "만 39세 이하(청년)", set: { "match.ownerYouth": "yes" } },
            { label: "여성 대표", set: { "match.ownerFemale": "yes" } },
            { label: "장애인 기업", set: { "match.ownerDisabled": "yes" } },
            { label: "해당 없음", alone: true, set: { "match.ownerYouth": "no", "match.ownerFemale": "no", "match.ownerDisabled": "no" } },
          ],
        },
        {
          id: "holdings",
          no: 4,
          say: "보유 현황 (중복 가능)",
          bold: [],
          type: "many",
          cells: ["match.hasExport", "match.hasPatentOrRnd", "match.hasInnovationCert", "match.hasDisaster"],
          options: [
            { label: "수출 실적·준비", set: { "match.hasExport": "yes" } },
            { label: "특허·연구소", set: { "match.hasPatentOrRnd": "yes" } },
            { label: "벤처·이노·메인비즈", set: { "match.hasInnovationCert": "yes" } },
            { label: "최근 재해·피해", set: { "match.hasDisaster": "yes" } },
            { label: "없음", alone: true, set: { "match.hasExport": "no", "match.hasPatentOrRnd": "no", "match.hasInnovationCert": "no", "match.hasDisaster": "no" } },
          ],
        },
      ],
    },
  ],
  cells: [
    { id: "loan.has", name: "대출 유무", kind: "choice" },
    { id: "loan.count", name: "총 대출 건수", kind: "int" },
    { id: "credit.overdue", name: "연체", kind: "choice" },
    { id: "arrears.nationalTax", name: "국세", kind: "choice" },
    { id: "credit.guaranteeTrouble", name: "나라돈 연체", kind: "choice" },
    { id: "credit.score", name: "신용점수", kind: "int" },
    { id: "arrears.localTax", name: "지방세", kind: "choice" },
    { id: "arrears.socialIns", name: "4대보험료", kind: "choice" },
    { id: "match.purposeWorking", name: "운전", kind: "choice" },
    { id: "match.purposeFacility", name: "시설", kind: "choice" },
    { id: "match.purposeRefi", name: "대환", kind: "choice" },
    { id: "match.purposeEmergency", name: "긴급", kind: "choice" },
    { id: "match.ownedProperty", name: "자가 담보", kind: "choice" },
    { id: "match.ownerYouth", name: "청년", kind: "choice" },
    { id: "match.ownerFemale", name: "여성", kind: "choice" },
    { id: "match.ownerDisabled", name: "장애인", kind: "choice" },
    { id: "match.hasExport", name: "수출", kind: "choice" },
    { id: "match.hasPatentOrRnd", name: "특허", kind: "choice" },
    { id: "match.hasInnovationCert", name: "인증", kind: "choice" },
    { id: "match.hasDisaster", name: "재해", kind: "choice" },
  ],
};

function Harness({ onChange }: { onChange: (f: ChecklistForm) => void }) {
  const [form, setForm] = useState<ChecklistForm>(() => formFromAnswers(FULL_V22_SPEC, null));
  const ctx: QuestionCtx = {
    spec: FULL_V22_SPEC,
    form,
    busy: false,
    styles: panelStyles("large"),
    digitsOnly: true,
    byField: {},
    uid: "t",
    edit: (_keys, fn) => {
      setForm((prev) => {
        const next = fn(prev);
        onChange(next);
        return next;
      });
    },
    resetErrs: vi.fn(),
  };
  return <PolicyFundSheetView spec={FULL_V22_SPEC} form={form} ctx={ctx} />;
}

let root: Root;
let host: HTMLDivElement;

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

function clickBtn(label: string) {
  const btn = [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => (b.textContent ?? "").trim() === label);
  if (!btn) throw new Error(`button not found: ${label}`);
  act(() => {
    btn.click();
  });
}

function setInput(ariaLabel: string, value: string) {
  const input = host.querySelector<HTMLInputElement>(`input[aria-label="${ariaLabel}"]`);
  if (!input) throw new Error(`input not found: ${ariaLabel}`);
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("PolicyFundSheetView (PDF v2.2 동일 7열 대출 표 + 2열 구역)", () => {
  it("v2.2 정본만 PDF 시트 대상으로 판별한다", () => {
    expect(isPolicyFundSheetV22(FULL_V22_SPEC)).toBe(true);
    expect(isPolicyFundSheetV22({ ...FULL_V22_SPEC, kind: "cert" })).toBe(false);
    expect(isPolicyFundSheetV22({ ...FULL_V22_SPEC, version: "policy-fund-v2" })).toBe(false);
  });

  it("있음을 누르지 않고도 7열 대출 표 1행·구역 2·구역 3이 즉시 보이고, 8건 추가 및 저장 계약이 일치한다", () => {
    let latest: ChecklistForm = formFromAnswers(FULL_V22_SPEC, null);
    act(() => {
      root.render(<Harness onChange={(f) => { latest = f; }} />);
    });

    const headers = [...host.querySelectorAll("thead th")].map((th) => th.textContent?.trim());
    expect(headers).toEqual([
      "#",
      "명의",
      "어디서 빌렸나요? / 나라돈(해당 시)",
      "시기(년·월)",
      "얼마를 빌렸나요? (최초 / 남음)",
      "대출 성격 (중복)",
      "연이자 7%↑",
    ]);
    expect(host.querySelectorAll("tbody tr")).toHaveLength(1);

    clickBtn("대표");
    setInput("대출 1 어디서 빌렸나요?", "국민은행");
    clickBtn("신보");
    setInput("대출 1 대출 년도", "2024");
    setInput("대출 1 대출 월", "05");
    setInput("대출 1 최초 빌린 금액(만원)", "5000");
    clickBtn("그대로");
    clickBtn("신용·보증");
    clickBtn("시설·설비");
    clickBtn("7% 이상");

    setInput("총 대출 건수 (선택)", "8");

    clickBtn("과거에 있었음(해소)");
    clickBtn("745~919점(중상)");
    clickBtn("고금리 대환");

    for (let i = 0; i < 7; i += 1) clickBtn("+ 대출 추가");
    expect(host.querySelectorAll("tbody tr")).toHaveLength(8);
    expect(document.activeElement?.getAttribute("aria-label")).toBe("대출 8 어디서 빌렸나요?");

    const out = answersFromForm(FULL_V22_SPEC, latest);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.answers.values["loan.has"]).toBe("yes");
    expect(out.answers.values["loan.count"]).toBe(8);
    expect(out.answers.values["credit.overdue"]).toBe("past");
    expect(out.answers.values["credit.score"]).toBe("band_745_919");
    expect(out.answers.values["match.purposeRefi"]).toBe("yes");
    expect(out.answers.rows?.loans?.[0]).toEqual({
      who: "owner",
      lender: "국민은행",
      agency: "kodit",
      borrowedAt: "2024-05",
      borrowed: 5000,
      left: "same",
      nature: ["credit", "facility"],
      rate7: "gte7",
    });
  });

  it("리뷰 회귀: loans에 when이 있더라도 행 입력 시 loan.has=yes 자동 맞춤 · 없음 선택 시 총 건수 잔상 제거", () => {
    const specWithWhen: ChecklistSpec = {
      ...FULL_V22_SPEC,
      groups: FULL_V22_SPEC.groups.map((g) =>
        g.id !== "loan"
          ? g
          : {
              ...g,
              questions: g.questions.map((q) => (q.id === "loans" ? { ...q, when: { cell: "loan.has", value: "yes" } } : q)),
            },
      ),
    };
    let latest: ChecklistForm = formFromAnswers(specWithWhen, null);
    function WhenHarness() {
      const [form, setForm] = useState<ChecklistForm>(() => formFromAnswers(specWithWhen, null));
      const ctx: QuestionCtx = {
        spec: specWithWhen,
        form,
        busy: false,
        styles: panelStyles("large"),
        digitsOnly: true,
        byField: {},
        uid: "w",
        edit: (_keys, fn) => {
          setForm((prev) => {
            const next = fn(prev);
            latest = next;
            return next;
          });
        },
        resetErrs: vi.fn(),
      };
      return <PolicyFundSheetView spec={specWithWhen} form={form} ctx={ctx} />;
    }
    act(() => {
      root.render(<WhenHarness />);
    });
    // 1번을 누르지 않고 바로 대출 1 은행명 입력 → loan.has 자동 yes로 보정되어 저장 시 행 유실 없음
    setInput("대출 1 어디서 빌렸나요?", "우리은행");
    const saved = answersFromForm(specWithWhen, latest);
    expect(saved.ok).toBe(true);
    if (saved.ok) {
      expect(saved.answers.values["loan.has"]).toBe("yes");
      expect(saved.answers.rows?.loans).toHaveLength(1);
      expect(saved.answers.rows?.loans?.[0].lender).toBe("우리은행");
    }
    // 총 건수 입력 후 「없음」 클릭 → 표시값이 비워지고 저장값도 null 일치
    setInput("총 대출 건수 (선택)", "5");
    expect(host.querySelector<HTMLInputElement>('input[aria-label="총 대출 건수 (선택)"]')?.value).toBe("5");
    const noBtn = [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => (b.textContent ?? "").trim() === "없음");
    act(() => {
      noBtn?.click();
    });
    expect(host.querySelector<HTMLInputElement>('input[aria-label="총 대출 건수 (선택)"]')?.value).toBe("");
    const savedNo = answersFromForm(specWithWhen, latest);
    expect(savedNo.ok).toBe(true);
    if (savedNo.ok) expect(savedNo.answers.values["loan.count"]).toBeNull();
  });
});
