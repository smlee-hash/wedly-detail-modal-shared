// 시험에 함께 쓰는 질문지 — 정책자금은 리포트 앱이 실제로 주는 질문지 그대로, 기업인증은 모양만 줄인 것.
import policyJson from "../__fixtures__/policy-fund-spec.json";
import type { ChecklistAnswers, ChecklistQuestion, ChecklistSaved, ChecklistSpec } from "../types";

export const POLICY = policyJson as unknown as ChecklistSpec;

export const CERT: ChecklistSpec = {
  version: "cert-checklist-v2",
  title: "기업인증 질문 리스트",
  header: [
    { id: "staff", label: "담당자" },
    { id: "phone", label: "연락처" },
  ],
  groups: [
    {
      id: "basic",
      title: "회사 기본 질문",
      target: "모든 회사",
      everyone: true,
      questions: [
        {
          id: "wage",
          no: 1,
          say: "월급이 밀린 적이 있으세요?",
          bold: ["월급"],
          type: "one",
          cells: ["arrears.wage"],
          options: [
            { label: "예", set: { "arrears.wage": "yes" } },
            { label: "아니오", set: { "arrears.wage": "no" } },
          ],
        },
        {
          id: "tax",
          no: 2,
          say: "지방세나 4대보험료 체납된 게 있으세요?",
          bold: [],
          type: "many",
          cells: ["arrears.localTax", "arrears.socialIns"],
          options: [
            { label: "지방세 체납", set: { "arrears.localTax": "yes" } },
            { label: "4대보험료 체납", set: { "arrears.socialIns": "yes" } },
            { label: "없음", set: { "arrears.localTax": "no", "arrears.socialIns": "no" }, alone: true },
          ],
        },
        { id: "people", no: 3, say: "연구할 사람은 몇 명인가요?", bold: [], type: "int", cells: ["lab.people"], after: "명", min: 0, max: 999 },
      ],
    },
  ],
  cells: [
    { id: "arrears.wage", name: "임금 체불", kind: "tri" },
    { id: "arrears.localTax", name: "지방세 체납", kind: "tri" },
    { id: "arrears.socialIns", name: "4대보험 체납", kind: "tri" },
    { id: "lab.people", name: "연구 인력", kind: "int" },
  ],
};

/** 2026-12-17 10:00 한국 시간. */
export const NOW = new Date("2026-12-17T01:00:00.000Z");

export function questionOf(spec: ChecklistSpec, id: string): ChecklistQuestion {
  const found = spec.groups.flatMap((g) => g.questions).find((q) => q.id === id);
  if (!found) throw new Error(`질문 없음: ${id}`);
  return found;
}

export function policyAnswers(over: Partial<ChecklistAnswers> = {}): ChecklistAnswers {
  const values = Object.fromEntries(POLICY.cells.map((c) => [c.id, null]));
  return {
    version: "policy-fund-v1",
    rows: { loans: [] },
    ...over,
    values: { ...values, ...(over.values ?? {}) },
  };
}

export const LOAN = {
  who: "company",
  lender: "예시은행",
  borrowedAt: "2023-05",
  left: 4200,
  source: "gov",
  agency: "kodit",
};

export function policySaved(over: Partial<ChecklistSaved> = {}): ChecklistSaved {
  return {
    answers: policyAnswers(),
    fileName: null,
    savedAt: "2026-12-16T14:05:00.000Z",
    savedBy: "김영업",
    savedByApp: "hive",
    ...over,
  };
}

export function certSaved(over: Partial<ChecklistSaved> = {}): ChecklistSaved {
  return {
    answers: {
      version: "cert-checklist-v2",
      checkedAt: null,
      staff: null,
      values: { "arrears.wage": "no", "arrears.localTax": null, "arrears.socialIns": null, "lab.people": 2 },
    },
    source: "form",
    fileName: null,
    answeredAt: "2026-12-16T14:05:00.000Z",
    savedAt: "2026-12-16T14:05:00.000Z",
    savedBy: "김영업",
    savedByApp: "hive",
    report: { status: "attached" },
    ...over,
  };
}
