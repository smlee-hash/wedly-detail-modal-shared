"use client";

import { useEffect, useRef } from "react";
import { largeValueText, type LargeValueItem } from "./large-value-guard";

type Props = {
  items: LargeValueItem[];
  /** 차수 이름(「1차 계약」) */
  tierName: (item: LargeValueItem) => string;
  onCancel: () => void;
  onConfirm: () => void;
};

/** 큰 값 저장 경고 창 — 「취소」면 저장하지 않고 원래 값으로, 「그래도 저장」이면 저장한다(노션 42a7). */
export function LargeValueDialog({ items, tierName, onCancel, onConfirm }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  // 초점은 단추가 아니라 창에 둔다 — 칸에서 누른 Enter 가 새로 초점을 받은 단추까지 누르지 않게.
  useEffect(() => { boxRef.current?.focus(); }, []);
  // 배경을 눌러 초점이 빠졌어도 Esc 는 이 창만 닫는다. 뒤의 상세창까지 닫히지 않게 가장 먼저 잡아 멈춘다.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onCancel();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onCancel]);
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" />
      <div
        ref={boxRef}
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        aria-label="큰 값 저장 확인"
        className="relative w-full max-w-sm rounded-2xl border border-wedly-bd bg-white shadow-2xl outline-none animate-modal-in"
      >
        <div className="px-5 pt-5 pb-3">
          <h3 className="text-wedly-sub font-bold text-wedly-navy break-keep">입력한 값이 맞는지 확인해 주세요</h3>
          <p className="mt-1 text-[12px] text-wedly-muted break-keep">수수료율이 100%를 넘거나 금액이 100억 원 이상입니다.</p>
        </div>
        <ul className="mx-5 mb-3 max-h-60 overflow-y-auto rounded-xl border border-wedly-bd">
          {items.map((item) => (
            <li key={`${item.tierIndex}:${item.key}`} className="flex items-center justify-between gap-3 border-b border-wedly-bd px-3 py-2 text-[12px] last:border-b-0">
              <span className="min-w-0 text-wedly-t2 break-keep">{tierName(item)} · {item.label}</span>
              <span className="flex-shrink-0 font-semibold tabular-nums text-wedly-red-ink">{largeValueText(item.kind, item.value)}</span>
            </li>
          ))}
        </ul>
        <p className="px-5 pb-4 text-[12px] text-wedly-t2 break-keep">「취소」를 누르면 저장하지 않고 원래 값으로 돌아갑니다.</p>
        <div className="flex items-center justify-end gap-2 rounded-b-2xl border-t border-wedly-bd/60 bg-wedly-bg-gray/50 px-5 py-3">
          <button type="button" onClick={onCancel} className="rounded-lg border border-wedly-bd bg-white px-4 py-2 text-[13px] font-medium text-wedly-t2 transition-colors hover:bg-wedly-bg-gray">취소</button>
          <button type="button" onClick={onConfirm} className="rounded-lg bg-wedly-accent px-4 py-2 text-[13px] font-bold text-white transition-colors hover:brightness-110">그래도 저장</button>
        </div>
      </div>
    </div>
  );
}
