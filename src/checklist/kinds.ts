// 체크리스트 종류별 이름표·단추 글·채우기 방식 — 화면이 종류마다 다른 글·모양을 한 표에서 읽는다.
import type { ChecklistKind } from "./types";

export type ChecklistKindConfig = {
  kind: ChecklistKind;
  title: string;
  tone: "accent" | "navy";
  size: "normal" | "large";
  saveLabel: string;
  savedMessage: string;
  /** PDF 파일 이름에 붙는 제목. */
  pdfName: string;
  /** 사진·파일 채우기 방식 — replace 는 통째로 바꾸고, merge 는 파일에서 읽힌 질문만 덮는다. */
  fill: "replace" | "merge";
};

export const CHECKLIST_KIND_CONFIG: Record<ChecklistKind, ChecklistKindConfig> = {
  cert: {
    kind: "cert",
    title: "기업인증제도 체크리스트",
    tone: "accent",
    size: "normal",
    saveLabel: "저장하고 리포트 만들기",
    savedMessage: "저장했습니다. 기업인증 리포트는 2분쯤 뒤 첨부 파일에 붙습니다.",
    pdfName: "기업인증 질문 리스트",
    fill: "replace",
  },
  "policy-fund": {
    kind: "policy-fund",
    title: "정책자금 체크리스트",
    tone: "navy",
    size: "large",
    saveLabel: "저장",
    savedMessage: "저장했습니다.",
    pdfName: "정책자금 체크리스트",
    fill: "merge",
  },
};
