"use client";

// 체크리스트 바 묶음(노션 NO.1003) — 종류마다 바 하나, 창은 한 번에 하나만 연다.
// 한 종류를 저장하면 나머지 종류만 서버 기록을 다시 읽는다(지방세·4대보험 체납 두 칸을 함께 쓰기 때문).
import { useCallback, useState } from "react";
import type { ChecklistClient } from "./client";
import { CHECKLIST_KIND_CONFIG } from "./kinds";
import type { ChecklistKind } from "./types";
import { ChecklistPanel } from "./ChecklistPanel";

export type ChecklistBarEntry = { kind: ChecklistKind; client: ChecklistClient };

/** 바 글의 줄바꿈 — 승인 시안 body{word-break:keep-all;overflow-wrap:anywhere}. 낱말 가운데서 끊지 않고, 끊을 곳이 없는 긴 글만 아무 데서나 끊는다. */
const KEEP_WORDS = "break-keep [overflow-wrap:anywhere]";

type BarsProps = { row: Record<string, unknown>; entries: readonly ChecklistBarEntry[]; onSaved?: (kind: ChecklistKind) => void };

/** 업체마다 새로 그린다 — 업체가 바뀌면 열린 창·적던 답·늦게 온 응답이 다음 업체에 남지 않는다. */
export function ChecklistBars({ row, entries, onSaved }: BarsProps) {
  if (entries.length === 0) return null;
  const company = [String(row._id ?? ""), ...entries.map((entry) => entry.client.biznoOfRow(row))].join("|");
  return <BarGroup key={company} row={row} entries={entries} onSaved={onSaved} />;
}

function BarGroup({ row, entries, onSaved: onSavedProp }: BarsProps) {
  const [openKind, setOpenKind] = useState<ChecklistKind | null>(null);
  const [refreshers] = useState(() => new Map<ChecklistKind, () => void>());

  // 사람이 누른 것은 바로 연다. 임시 저장 때문에 저절로 열리는 것(auto)은 이미 열린 창이 있으면 양보한다.
  const requestOpen = useCallback((kind: ChecklistKind, how: "auto" | "user") => {
    setOpenKind((cur) => (how === "user" ? kind : (cur ?? kind)));
  }, []);
  const onClose = useCallback((kind: ChecklistKind) => {
    setOpenKind((cur) => (cur === kind ? null : cur));
  }, []);
  const register = useCallback(
    (kind: ChecklistKind, refresh: (() => void) | null) => {
      if (refresh) refreshers.set(kind, refresh);
      else refreshers.delete(kind);
    },
    [refreshers],
  );
  const onSaved = useCallback(
    (kind: ChecklistKind) => {
      for (const [other, refresh] of refreshers) if (other !== kind) refresh();
      onSavedProp?.(kind);
      // 상세창의 리포트 재생성 영역(@wedly/ui-shared)이 체크리스트 변경 배지를 즉시 갱신할 수 있도록 알린다(NO.1051 §7-6).
      if (typeof window !== "undefined") {
        const entry = entries.find((e) => e.kind === kind);
        const bizno = entry ? entry.client.biznoOfRow(row) : "";
        window.dispatchEvent(new CustomEvent("wedly:checklist-saved", { detail: { kind, bizno } }));
      }
    },
    [refreshers, onSavedProp, entries, row],
  );

  return (
    <div className={`grid grid-cols-1 ${entries.length > 1 ? "min-[681px]:grid-cols-2" : ""} ${KEEP_WORDS}`}>
      {entries.map((entry, index) => (
        <ChecklistPanel
          key={entry.kind}
          row={row}
          config={CHECKLIST_KIND_CONFIG[entry.kind]}
          client={entry.client}
          open={openKind === entry.kind}
          second={index === 1}
          requestOpen={requestOpen}
          onClose={onClose}
          onSaved={onSaved}
          register={register}
        />
      ))}
    </div>
  );
}
