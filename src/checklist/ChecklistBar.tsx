"use client";

// 체크리스트 고정 바 하나(노션 NO.1003) — 상태를 갖지 않고 받은 값만 그린다. 모양은 승인 시안의 .bar.
import type { ReactNode, Ref } from "react";
import type { ChecklistKindConfig } from "./kinds";
import type { ChecklistKind } from "./types";

export type ChecklistBarState = "nobiz" | "loading" | "failed" | "forbidden" | "new" | "saved";

export type ChecklistBarProps = {
  config: ChecklistKindConfig;
  state: ChecklistBarState;
  /** 제목 아랫줄 글 — 상태마다 부르는 쪽이 정한다. */
  subText: string;
  /** 저장 뒤 리포트가 실패 상태면 설명 글만 붉게 보인다(기업인증). */
  reportFailed: boolean;
  /** 둘째 칸 — 저장 뒤(초록)면 왼쪽에 경계선이 붙는다. */
  second: boolean;
  triggerRef: Ref<HTMLButtonElement>;
  onClick: () => void;
};

const ICON_PROPS = {
  width: 22,
  height: 22,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

// 모듈 읽는 순간 그리지 않도록 함수로 둔다(React 가 아직 없을 수 있다).
const KIND_ICON: Record<ChecklistKind, () => ReactNode> = {
  cert: () => (
    <svg {...ICON_PROPS} strokeWidth="2.1">
      <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="m9 14 2 2 4-4" />
    </svg>
  ),
  "policy-fund": () => (
    <svg {...ICON_PROPS} strokeWidth="2.1">
      <path d="M3 21h18M4 10h16M12 3 4 7v3h16V7zM6 10v8M10 10v8M14 10v8M18 10v8" />
    </svg>
  ),
};

const savedIcon = (): ReactNode => (
  <svg {...ICON_PROPS} strokeWidth="2.4">
    <circle cx="12" cy="12" r="9" />
    <path d="m9 12 2 2 4-4" />
  </svg>
);

function barTone(state: ChecklistBarState, tone: ChecklistKindConfig["tone"], second: boolean): string {
  if (state === "new") {
    return tone === "navy"
      ? "bg-wedly-navy hover:bg-wedly-navy/90 text-white cursor-pointer focus-visible:ring-white/70"
      : "bg-wedly-accent hover:bg-wedly-accent-hover text-white cursor-pointer focus-visible:ring-white/70";
  }
  if (state === "saved") {
    const left = second ? " min-[681px]:border-l" : "";
    return `bg-wedly-bg-green/25 hover:bg-wedly-bg-green/40 border-b border-wedly-bd-green${left} text-wedly-navy cursor-pointer focus-visible:ring-wedly-accent/40`;
  }
  if (state === "failed") {
    return "bg-wedly-bg-red/35 hover:bg-wedly-bg-red/55 border-b border-wedly-bd-red text-wedly-navy cursor-pointer focus-visible:ring-wedly-accent/40";
  }
  if (state === "forbidden") {
    return "bg-wedly-bg-red/35 border-b border-wedly-bd-red text-wedly-navy cursor-default focus-visible:ring-wedly-accent/40";
  }
  return "bg-wedly-bg-gray/60 border-b border-wedly-bd text-wedly-navy cursor-default focus-visible:ring-wedly-accent/40";
}

function iconTone(state: ChecklistBarState): string {
  if (state === "new") return "bg-white/20 text-white";
  if (state === "saved") return "bg-wedly-bg-green/65 text-wedly-green-ink";
  if (state === "failed" || state === "forbidden") return "bg-wedly-bg-red text-wedly-red-ink";
  return "bg-wedly-bd/60 text-wedly-t2";
}

function subTone(state: ChecklistBarState, reportFailed: boolean): string {
  if (state === "new") return "text-white max-[680px]:hidden";
  if (state === "saved") return reportFailed ? "text-wedly-red-ink font-medium" : "text-wedly-t2";
  if (state === "failed" || state === "forbidden") return "text-wedly-red-ink font-medium";
  return "text-wedly-t2";
}

export function ChecklistBar({ config, state, subText, reportFailed, second, triggerRef, onClick }: ChecklistBarProps) {
  const isNew = state === "new";
  const isSaved = state === "saved";
  const disabled = state === "nobiz" || state === "loading" || state === "forbidden";
  return (
    <button
      ref={triggerRef}
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-haspopup={isNew || isSaved ? "dialog" : undefined}
      className={[
        "grow w-full min-w-0 min-h-[76px] max-[680px]:min-h-[72px] px-6 py-3.5 max-[680px]:px-3.5 max-[680px]:py-3 flex items-center justify-between gap-3.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset",
        barTone(state, config.tone, second),
      ].join(" ")}
    >
      <span className="flex items-center gap-3 min-w-0">
        <span aria-hidden="true" className={`w-10 h-10 rounded-[10px] inline-flex items-center justify-center shrink-0 ${iconTone(state)}`}>
          {isSaved ? savedIcon() : KIND_ICON[config.kind]()}
        </span>
        <span className="grid gap-0.5 min-w-0">
          <span className="flex items-center gap-2 flex-wrap">
            <span className={`text-wedly-page font-bold ${isNew ? "text-white" : "text-wedly-navy"}`}>{config.title}</span>
            {isNew && (
              <span className="rounded-full bg-wedly-bg-yellow text-wedly-t1 px-2 py-0.5 text-wedly-hint font-bold whitespace-nowrap">미작성</span>
            )}
            {isSaved && (
              <span className="rounded-full bg-wedly-bg-green/75 text-wedly-green-ink px-2 py-0.5 text-wedly-hint font-bold whitespace-nowrap">
                작성 완료
              </span>
            )}
          </span>
          <span className={`text-wedly-sub break-keep break-words min-w-0 ${subTone(state, reportFailed)}`}>{subText}</span>
        </span>
      </span>
      {isNew && (
        <span className="rounded-[10px] bg-white text-wedly-accent-ink px-[18px] py-2.5 text-wedly-section font-bold whitespace-nowrap shrink-0">입력하기</span>
      )}
      {isSaved && (
        <span className="rounded-[10px] bg-white border border-wedly-bd-green text-wedly-green-ink px-[18px] py-2.5 text-wedly-section font-bold whitespace-nowrap shrink-0">
          보기 · 수정
        </span>
      )}
      {state === "failed" && (
        <span className="rounded-[10px] bg-white border border-wedly-bd-red text-wedly-red-ink px-[18px] py-2.5 text-wedly-section font-bold whitespace-nowrap shrink-0">
          다시 시도
        </span>
      )}
      {state === "loading" && <span aria-hidden className="shrink-0 w-4 h-4 border-2 border-wedly-bd border-t-wedly-accent rounded-full animate-spin" />}
    </button>
  );
}
