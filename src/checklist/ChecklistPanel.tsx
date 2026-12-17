"use client";

// 체크리스트 한 종류의 바 하나와 창 하나(노션 NO.818·NO.1003).
// 화면은 질문지 정본(spec.groups·questions·options)을 그대로 그린다 — 질문·선택지·안내·힌트·꼬리 글을 하드코딩하지 않는다.
// 상태·흐름은 use-checklist-panel, 바는 ChecklistBar, 창은 ChecklistDialog 가 맡는다.
import type { ChecklistClient } from "./client";
import type { ChecklistKindConfig } from "./kinds";
import type { ChecklistKind } from "./types";
import { ChecklistBar } from "./ChecklistBar";
import { ChecklistDialog } from "./ChecklistDialog";
import { useChecklistPanel } from "./use-checklist-panel";

export type ChecklistPanelProps = {
  row: Record<string, unknown>;
  config: ChecklistKindConfig;
  client: ChecklistClient;
  /** 이 종류의 창이 열려 있는가 — 바 묶음이 한 번에 하나만 열리게 정한다. */
  open: boolean;
  /** 바 묶음의 둘째 칸인가(저장 뒤 왼쪽 경계선). */
  second: boolean;
  requestOpen: (kind: ChecklistKind, how: "auto" | "user") => void;
  onClose: (kind: ChecklistKind) => void;
  onSaved: (kind: ChecklistKind) => void;
  register: (kind: ChecklistKind, refresh: (() => void) | null) => void;
};

export function ChecklistPanel({ row, config, client, open, second, requestOpen, onClose, onSaved, register }: ChecklistPanelProps) {
  const p = useChecklistPanel({ row, config, client, open, requestOpen, onClose, onSaved, register });
  return (
    <div className="min-w-0 flex flex-col">
      <ChecklistBar
        config={config}
        state={p.barState}
        subText={p.barSubText}
        reportFailed={p.reportFailed}
        second={second}
        triggerRef={p.triggerRef}
        onClick={p.onBarClick}
      />
      {p.dialogOpen && p.spec && p.form && <ChecklistDialog p={p} spec={p.spec} form={p.form} />}
    </div>
  );
}
