// 체크리스트 고정 바의 저장 요약·리포트 상태 글 + 한국 시간 변환(순수 모듈, React 없음).
import type { ChecklistReportStatus, ChecklistSaved } from "./types";

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 한국 시간으로 옮긴 ISO 글자 — 앞에서 자르면 한국 날짜(0~10)·시각(11~16)이 된다. */
export function kstIso(at: Date): string {
  return new Date(at.getTime() + KST_OFFSET_MS).toISOString();
}

/** 한국 시간 기준 날짜(YYYY-MM-DD) — 기본은 오늘. */
export function todayKst(now: Date = new Date()): string {
  return kstIso(now).slice(0, 10);
}

const REPORT_STATUS_TEXT: Record<ChecklistReportStatus, string> = {
  pending: "리포트 만드는 중",
  attached: "리포트 첨부됨",
  "no-taxbot": "택스봇 자료가 오면 만듭니다",
  busy: "택스봇 자료 받는 중 — 곧 다시 만듭니다",
  invalid: "답을 다시 확인해 주세요",
  "verify-failed": "리포트 검사에서 멈춤 — 담당자 확인 중",
  error: "리포트를 만들지 못했습니다 — 다시 저장해 주세요",
};

export function reportStatusText(status: ChecklistReportStatus | undefined): string {
  return status !== undefined && Object.prototype.hasOwnProperty.call(REPORT_STATUS_TEXT, status)
    ? REPORT_STATUS_TEXT[status]
    : "리포트 상태를 확인하지 못했습니다";
}

/** 「12/16 23:05 김영업 저장」 — 한국 시간, 리포트가 있는 종류(기업인증)만 뒤에 상태를 덧붙인다. */
export function summaryLine(saved: ChecklistSaved | null): string {
  if (!saved) return "입력하기";
  const who = typeof saved.savedBy === "string" && saved.savedBy.trim() ? saved.savedBy.trim() : "이름 없음";
  const t = Date.parse(saved.savedAt);
  const when = Number.isNaN(t)
    ? ""
    : (() => {
        const s = kstIso(new Date(t));
        return `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))} ${s.slice(11, 16)} `;
      })();
  const head = `${when}${who} 저장`;
  return saved.report ? `${head} · ${reportStatusText(saved.report.status)}` : head;
}
