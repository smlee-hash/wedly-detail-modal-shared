"use client";

// 체크리스트 창(머리·윗단추·본문·바닥, 노션 NO.818·NO.1003). 글·크기는 종류 설정(config)과 panel-styles 에서 온다.
import { createPortal } from "react-dom";
import type { ChecklistSpec } from "./types";
import { ChecklistQuestionBlock } from "./ChecklistQuestionBody";
import { FieldError, type QuestionCtx } from "./ChecklistRows";
import { PolicyFundSheetView, isPolicyFundSheetV22 } from "./PolicyFundSheetView";
import { todayKst, type ChecklistForm } from "./form-state";
import { isQuestionShown } from "./rows";
import type { PanelController } from "./use-checklist-panel";

const MSG_STYLE: Record<"ok" | "no" | "info", string> = {
  ok: "bg-wedly-bg-green text-wedly-green-ink",
  no: "bg-wedly-bg-red text-wedly-red-ink",
  info: "bg-wedly-bg-blue text-wedly-accent-ink",
};

const FILE_ACCEPT =
  "image/jpeg,image/png,image/webp,image/gif,application/pdf,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const SVG = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

function PrintIcon({ size, className }: { size: number; className: string }) {
  return (
    <svg width={size} height={size} {...SVG} strokeWidth="2" className={className}>
      <path d="M6 9V2h12v7" />
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <rect x="6" y="14" width="12" height="8" />
    </svg>
  );
}

function SheetMenu({ p }: { p: PanelController }) {
  const { styles, busy, onSheet } = p;
  const icons = p.config.dialog === "classic";
  return (
    <div role="menu" aria-label="PDF 다운로드 및 인쇄" className={styles.menu}>
      <button
        type="button"
        role="menuitem"
        disabled={busy !== null}
        onClick={() => {
          p.closeMenu();
          void onSheet("pdf");
        }}
        className={styles.menuItem}
      >
        {icons && (
          <svg width="15" height="15" {...SVG} strokeWidth="2" className="shrink-0 text-wedly-accent-ink">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
        )}
        <span className="min-w-0">
          <span className={`block font-semibold text-wedly-navy${icons ? " leading-tight" : ""}`}>PDF 다운로드</span>
          {styles.menuNote && <span className={styles.menuNote}>질문지 PDF 파일 저장</span>}
        </span>
      </button>
      <button
        type="button"
        role="menuitem"
        disabled={busy !== null}
        onClick={() => {
          p.closeMenu();
          void onSheet("print");
        }}
        className={styles.menuItem}
      >
        {icons && <PrintIcon size={15} className="shrink-0 text-wedly-t2" />}
        <span className="min-w-0">
          <span className={`block font-semibold text-wedly-navy${icons ? " leading-tight" : ""}`}>인쇄</span>
          {styles.menuNote && <span className={styles.menuNote}>종이 질문지 바로 출력</span>}
        </span>
      </button>
    </div>
  );
}

function Toolbar({ p }: { p: PanelController }) {
  const { styles, busy, menuOpen, fileInput, sheetMenuRef } = p;
  const sheetBusy = busy === "pdf" || busy === "print";
  // 정책자금 승인 시안은 윗줄 단추가 글자뿐이고 차림표 단추 끝에 「▾」를 붙인다.
  const icons = p.config.dialog === "classic";
  return (
    <div className={styles.toolbar}>
      <input ref={fileInput} type="file" accept={FILE_ACCEPT} className="hidden" onChange={(e) => void p.onPickFile(e)} />
      <button type="button" disabled={busy !== null} onClick={() => fileInput.current?.click()} className={styles.photoBtn}>
        {icons && (
          <svg width="14" height="14" {...SVG} strokeWidth="2" className="shrink-0">
            <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
            <circle cx="12" cy="13" r="3" />
          </svg>
        )}
        <span>{busy === "read" ? "사진 읽는 중…" : "사진·PDF로 채우기"}</span>
      </button>
      <div ref={sheetMenuRef} className={styles.menuAnchor}>
        <button
          type="button"
          className={styles.sheetBtn}
          disabled={busy !== null}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={p.toggleMenu}
        >
          {icons && <PrintIcon size={14} className="shrink-0" />}
          <span>{sheetBusy ? "만드는 중…" : icons ? "PDF · 인쇄" : "PDF · 인쇄 ▾"}</span>
          {icons && (
            <svg width="12" height="12" {...SVG} strokeWidth="2.2" className={`shrink-0 transition-transform ${menuOpen ? "rotate-180" : ""}`}>
              <path d="m6 9 6 6 6-6" />
            </svg>
          )}
        </button>
        {menuOpen && <SheetMenu p={p} />}
      </div>
      {sheetBusy && <span className="sr-only">문서를 만드는 중입니다</span>}
    </div>
  );
}

function HeaderFields({ p, spec, form, compact = false }: { p: PanelController; spec: ChecklistSpec; form: ChecklistForm; compact?: boolean }) {
  const { styles, uid, errs, busy, edit } = p;
  if (spec.header.length === 0) return null;
  return (
    <div
      className={
        compact
          ? "grid gap-2.5 grid-cols-2 md:grid-cols-4 min-w-0"
          : (styles.headGrid ??
            (spec.header.length > 2 ? "grid gap-3 grid-cols-1 sm:grid-cols-2 md:grid-cols-4 min-w-0" : "grid gap-3 grid-cols-1 sm:grid-cols-2 min-w-0"))
      }
    >
      {spec.header.map((head) => {
        const id = head.id;
        const inputId = `${uid}-${id}`;
        const errId = `${inputId}-err`;
        const bad = !!errs.byField[id];
        const cls = compact
          ? `h-9 rounded-lg border bg-white px-2.5 text-[13px] text-wedly-t1 w-full min-w-0 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-wedly-accent focus-visible:outline-offset-1 disabled:bg-wedly-bg-gray/40 ${bad ? "border-wedly-red" : "border-wedly-bd hover:border-wedly-bd-blue"}`
          : `${styles.input} ${bad ? styles.inputBad : styles.inputOk} w-full min-w-0`;
        return (
          <div key={id} className={compact ? "grid gap-1 min-w-0 content-start" : styles.headField}>
            <label htmlFor={inputId} className={compact ? "text-[12px] font-semibold text-wedly-t2" : styles.label}>
              {head.label}
            </label>
            {id === "checkedAt" ? (
              <input
                id={inputId}
                type="date"
                max={todayKst()}
                value={form.checkedAt}
                disabled={busy !== null}
                aria-invalid={bad}
                aria-describedby={bad ? errId : undefined}
                onChange={(e) => {
                  const v = e.target.value;
                  edit(["checkedAt"], (f) => ({ ...f, checkedAt: v }));
                }}
                className={cls}
              />
            ) : (
              <input
                id={inputId}
                type={id === "phone" ? "tel" : "text"}
                inputMode={id === "phone" ? "tel" : undefined}
                maxLength={40}
                value={form[id]}
                disabled={busy !== null}
                autoComplete="off"
                aria-invalid={bad}
                aria-describedby={bad ? errId : undefined}
                onChange={(e) => {
                  const v = e.target.value;
                  edit([id], (f) => ({ ...f, [id]: v }));
                }}
                className={cls}
              />
            )}
            <FieldError id={errId} text={errs.byField[id]} className={styles.err} />
          </div>
        );
      })}
    </div>
  );
}

function Groups({ p, spec, form }: { p: PanelController; spec: ChecklistSpec; form: ChecklistForm }) {
  const { styles } = p;
  const ctx: QuestionCtx = {
    spec,
    form,
    busy: p.busy !== null,
    styles,
    digitsOnly: p.digitsOnly,
    byField: p.errs.byField,
    uid: p.uid,
    edit: p.edit,
    resetErrs: p.resetErrs,
  };
  return (
    <div className={styles.groups}>
      {spec.groups.map((group) => (
        <section key={group.id} className={styles.group}>
          {(group.title || group.target) && (
            <div className={styles.groupHead}>
              {group.title && (
                <h4 className="m-0 text-wedly-sub font-bold text-wedly-navy">
                  {styles.groupTitle ? <span className={styles.groupTitle}>{group.title}</span> : group.title}
                </h4>
              )}
              {group.target && (
                <span
                  className={[
                    "inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap",
                    group.everyone ? "bg-white text-wedly-accent-ink border-wedly-bd-blue" : "bg-wedly-bg-yellow text-wedly-t1 border-wedly-gold/50",
                  ].join(" ")}
                >
                  {group.target}
                </span>
              )}
            </div>
          )}
          <div className="divide-y divide-wedly-bd/60">
            {group.questions
              .filter((q) => !q.when)
              .map((q) => (
                <ChecklistQuestionBlock
                  key={q.id}
                  q={q}
                  ctx={ctx}
                  followUps={group.questions.filter((w) => w.when && q.cells.includes(w.when.cell) && isQuestionShown(w, form))}
                />
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function Footer({ p }: { p: PanelController }) {
  const { styles, msg, busy, config } = p;
  return (
    <div className={styles.foot}>
      <p role="status" aria-live="polite" className={msg ? `${styles.msgBox} ${MSG_STYLE[msg.kind]}` : "sr-only"}>
        {msg?.text ?? ""}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {p.hasConflict && (
            <button type="button" className={styles.btnSecondary} disabled={busy !== null} onClick={() => void p.onReloadSaved()}>
              저장된 답 불러오기
            </button>
          )}
          {p.restored && !p.hasConflict && (
            <button type="button" className={styles.btnSecondary} disabled={busy !== null} onClick={p.onRevertDraft}>
              저장된 답으로 되돌리기
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={styles.btnSecondary} onClick={p.closeDialog}>
            닫기
          </button>
          <button type="button" className={styles.btnPrimary} disabled={busy !== null} onClick={() => void p.onSave()}>
            {config.saveLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ChecklistDialog({ p, spec, form }: { p: PanelController; spec: ChecklistSpec; form: ChecklistForm }) {
  const { styles, config, companyName } = p;
  if (typeof document === "undefined") return null;
  const sheetV22 = isPolicyFundSheetV22(spec);
  const sheetCtx: QuestionCtx | null = sheetV22
    ? {
        spec,
        form,
        busy: p.busy !== null,
        styles,
        digitsOnly: p.digitsOnly,
        byField: p.errs.byField,
        uid: p.uid,
        edit: p.edit,
        resetErrs: p.resetErrs,
      }
    : null;
  return createPortal(
    <div className={styles.overlay} onClick={p.onBackdrop}>
      <div
        ref={p.dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={p.titleId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={
          sheetV22
            ? "bg-white rounded-2xl shadow-xl border border-wedly-bd w-[min(96vw,1160px)] max-h-[92dvh] flex flex-col overflow-hidden outline-none break-keep [overflow-wrap:anywhere]"
            : styles.dialog
        }
      >
        <div className={styles.head}>
          <div className={sheetV22 ? "flex items-center gap-2.5 min-w-0 flex-wrap" : "flex items-center gap-2.5 min-w-0"}>
            {/* 제목 층(section)은 h2 에 그대로 적는다 — 앱의 글자 층 검사가 이 파일만 읽는다. 큰 창의 17px 은 안쪽 글이 정한다. */}
            <h2 id={p.titleId} className="m-0 text-wedly-section font-semibold text-wedly-t1 shrink-0">
              <span className={styles.title}>{config.title}</span>
            </h2>
            {companyName && <span className={styles.company}>{companyName}</span>}
            {sheetV22 && <span className="text-[12px] text-wedly-t3 hidden sm:inline">기대출 · 금리 · 신용 · 맞춤 자금 매칭 확인용</span>}
          </div>
          <button
            type="button"
            onClick={p.closeDialog}
            aria-label="닫기"
            className={styles.closeX}
          >
            ×
          </button>
        </div>
        <Toolbar p={p} />
        <div id={p.bodyId} className={sheetV22 ? "flex-1 overflow-y-auto px-5 py-3.5 max-[681px]:p-3 grid gap-3.5 min-w-0 content-start auto-rows-max" : styles.body}>
          {p.reportNote && (
            <p className="m-0 rounded-lg px-3 py-2 text-[13px] sm:text-[12px] whitespace-pre-line bg-wedly-bg-red text-wedly-red-ink">{p.reportNote}</p>
          )}
          <HeaderFields p={p} spec={spec} form={form} compact={sheetV22} />
          {sheetV22 && sheetCtx ? <PolicyFundSheetView spec={spec} form={form} ctx={sheetCtx} /> : <Groups p={p} spec={spec} form={form} />}
        </div>
        <Footer p={p} />
      </div>
    </div>,
    document.body,
  );
}
