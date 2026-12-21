import { describe, expect, it } from "vitest";
import { isChecklistSpec, parseChecklistAnswers } from "../guards";
import { answersFromForm, formFromAnswers, mergeAnswersIntoForm, pickIntOption, setIntText } from "../form-state";
import { addRow, pickRowOption, setRowText, toggleRowMany } from "../rows";
import type { ChecklistSpec } from "../types";

const V22_SPEC: ChecklistSpec = {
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
          id: "loans",
          no: 1,
          say: "있는 대출을 아래 표에 한 줄씩 모두 적어 주세요.",
          bold: [],
          type: "rows",
          cells: [],
          when: { cell: "loan.has", value: "yes" },
          list: "loans",
          rowLabel: "대출",
          addLabel: "대출 추가",
          maxRows: 50,
          fields: [
            { id: "who", say: "명의", type: "one", options: [{ label: "대표님", value: "owner" }, { label: "회사", value: "company" }] },
            { id: "lender", say: "어디서 빌렸나요?", type: "text", hint: "예: 국민은행" },
            { id: "agency", say: "나라돈", type: "one", options: [{ label: "신보", value: "kodit" }, { label: "일반", value: "bank" }] },
            { id: "borrowedAt", say: "시기", type: "month" },
            { id: "borrowed", say: "최초", type: "int", after: "만원", min: 0, max: 99999999, options: [{ label: "모름", value: "unknown" }] },
            { id: "left", say: "남음", type: "int", after: "만원", min: 0, max: 99999999, options: [{ label: "거의 그대로", value: "same" }, { label: "모름", value: "unknown" }] },
            {
              id: "nature",
              say: "대출 성격",
              type: "many",
              options: [
                { label: "신용·보증", value: "credit" },
                { label: "담보", value: "collateral" },
                { label: "시설·설비", value: "facility" },
                { label: "카드·할부", value: "card" },
                { label: "모름", value: "unknown", alone: true },
              ],
            },
            { id: "rate7", say: "연이자 7%↑", type: "one", options: [{ label: "7% 이상", value: "gte7" }, { label: "7% 미만", value: "lt7" }, { label: "모름", value: "unknown" }] },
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
          say: "대출·카드값 연체가 있나요?",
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
          id: "score",
          no: 2,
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
      ],
    },
  ],
  cells: [
    { id: "loan.has", name: "대출 유무", kind: "choice" },
    { id: "credit.overdue", name: "연체", kind: "choice" },
    { id: "credit.score", name: "신용점수", kind: "int" },
  ],
};

describe("NO.1051 정책자금 체크리스트 v2.2 공용 부품 확장", () => {
  it("v2.2 정본 스펙(text/one/many/int옵션/month·신용점수 4구간·maxRows=50)이 가드를 통과한다", () => {
    expect(isChecklistSpec(V22_SPEC)).toBe(true);
  });

  it("대출 8건(6건 초과)을 추가하고 text/one/many/int(그대로·모름)/month를 입력·저장·재복원할 수 있다", () => {
    let form = formFromAnswers(V22_SPEC, null);
    form = { ...form, values: { ...form.values, "loan.has": "yes", "credit.overdue": "past" } };
    const loansQ = V22_SPEC.groups[0].questions[1];
    for (let i = 0; i < 8; i += 1) {
      form = addRow(form, loansQ);
      form = pickRowOption(form, loansQ, i, "who", i % 2 === 0 ? "company" : "owner");
      form = setRowText(form, loansQ, i, "lender", `은행${i + 1}`);
      form = setRowText(form, loansQ, i, "borrowedAt", "2024-05");
      form = setRowText(form, loansQ, i, "borrowed", String((i + 1) * 1000));
      if (i === 6) form = pickRowOption(form, loansQ, i, "left", "same");
      else if (i === 7) form = pickRowOption(form, loansQ, i, "left", "unknown");
      else form = setRowText(form, loansQ, i, "left", String((i + 1) * 500));
      form = toggleRowMany(form, loansQ, i, "nature", "credit");
      form = toggleRowMany(form, loansQ, i, "nature", "facility");
      form = pickRowOption(form, loansQ, i, "rate7", i === 7 ? "gte7" : "lt7");
    }
    // 신용점수 구간 선택 → 숫자 입력 → 다시 구간 선택 상호 배타 확인
    const scoreQ = V22_SPEC.groups[1].questions[1];
    form = setIntText(form, "credit.score", "820");
    form = pickIntOption(form, scoreQ, scoreQ.options![1]);
    expect(form.intText["credit.score"]).toBe("");
    expect(form.values["credit.score"]).toBe("band_745_919");

    const out = answersFromForm(V22_SPEC, form);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.answers.rows?.loans).toHaveLength(8);
    expect(out.answers.rows?.loans[6].left).toBe("same");
    expect(out.answers.rows?.loans[7].left).toBe("unknown");
    expect(out.answers.rows?.loans[7].nature).toEqual(["credit", "facility"]);
    expect(out.answers.rows?.loans[7].rate7).toBe("gte7");
    expect(out.answers.values["credit.score"]).toBe("band_745_919");

    // parseChecklistAnswers → formFromAnswers 왕복 복원
    const parsed = parseChecklistAnswers(out.answers);
    expect(parsed?.version).toBe("policy-fund-v2.2");
    const reopened = formFromAnswers(V22_SPEC, parsed);
    expect(reopened.rows?.loans).toHaveLength(8);
    expect(reopened.rows?.loans[7].nature).toBe("credit,facility");
    expect(reopened.values["credit.score"]).toBe("band_745_919");
  });

  it("구 policy-fund-v2 저장본(overdue=yes, who=대표님, borrowedAt=2023년 5월)도 오류 없이 열리고 표시된다", () => {
    const legacy = parseChecklistAnswers({
      version: "policy-fund-v2",
      values: { "loan.has": "yes", "credit.overdue": "yes", "credit.score": 780 },
      rows: { loans: [{ who: "대표님", lender: "신한은행", borrowedAt: "2023년 5월" }] },
    });
    expect(legacy?.version).toBe("policy-fund-v2");
    const form = formFromAnswers(V22_SPEC, legacy);
    expect(form.values["credit.overdue"]).toBe("current");
    expect(form.intText["credit.score"]).toBe("780");
    expect(form.rows?.loans?.[0].who).toBe("owner");
    expect(form.rows?.loans?.[0].borrowedAt).toBe("2023-05");

    // 자유입력 구 v2 명의("대표"·"개인"·"법인"·"대표자")도 유실 없이 owner/company 로 복원된다.
    const legacyFreeWho = parseChecklistAnswers({
      version: "policy-fund-v2",
      values: { "loan.has": null },
      rows: { loans: [{ who: "대표" }, { who: "개인" }, { who: "법인" }, { who: "대표자" }] },
    });
    const whoForm = formFromAnswers(V22_SPEC, legacyFreeWho);
    expect(whoForm.values["loan.has"]).toBe("yes");
    expect(whoForm.rows?.loans?.map((r) => r.who)).toEqual(["owner", "owner", "company", "owner"]);
    const whoOut = answersFromForm(V22_SPEC, whoForm);
    expect(whoOut.ok).toBe(true);
    if (whoOut.ok) {
      expect(whoOut.answers.rows?.loans?.map((r) => r.who)).toEqual(["owner", "owner", "company", "owner"]);
    }
  });

  it("구 v2 저장본·파일 채우기에서 loan.has가 비어 있거나 unknown이어도 rows.loans가 있으면 yes로 보정해 숨김·삭제를 막는다(명시적 no는 유지)", () => {
    const legacyNoFlag = parseChecklistAnswers({
      version: "policy-fund-v2",
      values: { "loan.has": null, "credit.overdue": "yes" },
      rows: { loans: [{ who: "대표님", lender: "신한은행", borrowedAt: "23년 5월" }] },
    });
    const form = formFromAnswers(V22_SPEC, legacyNoFlag);
    expect(form.values["loan.has"]).toBe("yes");
    expect(form.rows?.loans?.[0].borrowedAt).toBe("2023-05");
    const saved = answersFromForm(V22_SPEC, form);
    expect(saved.ok).toBe(true);
    if (saved.ok) {
      expect(saved.answers.values["loan.has"]).toBe("yes");
      expect(saved.answers.rows?.loans).toHaveLength(1);
    }

    // 파일 채우기 경로에서도 동일하게 loan.has=null + loans 존재 시 yes 보정
    const base = formFromAnswers(V22_SPEC, null);
    const merged = mergeAnswersIntoForm(V22_SPEC, base, {
      version: "policy-fund-v2.2",
      values: { "loan.has": null },
      rows: { loans: [{ who: "company", lender: "국민은행", borrowedAt: "202305", borrowed: 5000 }] },
    });
    expect(merged.values["loan.has"]).toBe("yes");
    expect(merged.rows?.loans?.[0].borrowedAt).toBe("2023-05");

    // 명시적 no 저장본은 기존대로 no 유지
    const explicitNo = formFromAnswers(V22_SPEC, {
      version: "policy-fund-v2",
      values: { "loan.has": "no" },
      rows: { loans: [{ who: "company", lender: "신한은행" }] },
    });
    expect(explicitNo.values["loan.has"]).toBe("no");
  });

  it("many 칸의 alone 충돌은 저장 시 오류로 차단되고, 비정상 월 표기(2023-100)는 잘리지 않는다", () => {
    const conflict = formFromAnswers(V22_SPEC, {
      version: "policy-fund-v2.2",
      values: { "loan.has": "yes" },
      rows: { loans: [{ lender: "기업은행", borrowedAt: "2023-100", nature: ["credit", "unknown"] }] },
    });
    expect(conflict.rows?.loans?.[0].borrowedAt).toBe("2023-100");
    const out = answersFromForm(V22_SPEC, conflict);
    expect(out.ok).toBe(false);
    if (!out.ok) {
      expect(out.fieldErrors.some((e) => e.field === "loans.0.nature")).toBe(true);
      expect(out.fieldErrors.some((e) => e.field === "loans.0.borrowedAt")).toBe(true);
    }
  });
});
