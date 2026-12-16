"use client";

// 업체 상세창 「기본정보」 탭의 「기업인증 체크리스트」(노션 NO.818).
// 화면은 질문지 정본(spec.groups·questions·options)을 그대로 그린다 — 질문·선택지·안내·힌트·꼬리 글을 하드코딩하지 않는다.
// 「PDF 다운로드」「인쇄」 버튼으로 현재 입력한 답 그대로(또는 빈 질문지)를 출력한다.
import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from "react";
import { createPortal } from "react-dom";
import type { ChecklistQuestion, ChecklistSaved, ChecklistSpec } from "./types";
import { compressImageIfNeeded, printPngBlob, readAsBase64, triggerBlobDownload } from "./browser-files";
import { companyNameOfRow, type ChecklistClient } from "./client";
import { dropDraft, readDraft, restoreDecision, saveDraft } from "./draft";
import {
  MAX_CHECKLIST_MEDIA_BYTES,
  answersFromForm,
  buildChecklistPdfFilename,
  checkChecklistUploadFile,
  fieldErrorMap,
  formFromAnswers,
  isBlankAnswers,
  isOptionSelected,
  pickOne,
  questionError,
  sanitizeFormForSpec,
  setIntText,
  setMonthsText,
  splitBoldSegments,
  summaryLine,
  todayKst,
  toggleMany,
  toggleMonthsOption,
  type ChecklistForm,
} from "./form-state";

type Msg = { kind: "ok" | "no" | "info"; text: string } | null;
type Errs = { byField: Record<string, string>; general: string };
type Busy = "save" | "read" | "reload" | "pdf" | "print" | null;
type Conflict = { saved: ChecklistSaved | null } | null;
type LoadError = { message: string; forbidden: boolean } | null;

const NO_ERRS: Errs = { byField: {}, general: "" };
const FIX_RED = "빨간 글씨 칸을 고친 뒤 다시 눌러 주세요.";
const FILE_DONE = "사진·파일에서 답을 채웠습니다 — 원본과 한 번 더 확인한 뒤 저장해 주세요.";
const FILE_READ_FAILED = "사진·파일을 읽지 못했습니다. 다시 선택해 주세요.";
const PHOTO_TOO_BIG = "사진 크기가 5MB를 넘습니다 — 용량을 줄여 다시 올려 주세요.";
const CONFLICT_TEXT = "그 사이 다른 사람이 저장했습니다. 새로 저장된 내용을 불러온 뒤 다시 고쳐 주세요.";
const CONFLICT_LOADED = "다른 사람이 저장한 내용을 불러왔습니다. 확인한 뒤 저장해 주세요.";
const SAVED_OK = "저장했습니다. 기업인증 리포트는 2분쯤 뒤 첨부 파일에 붙습니다.";
const DRAFT_RESTORED = "저장하지 않은 입력을 되살렸습니다. 확인한 뒤 저장해 주세요.";

const INPUT_BASE =
  "rounded-lg border bg-white text-wedly-t1 px-3 py-1.5 min-h-[40px] sm:min-h-[30px] text-[16px] sm:text-[13px] placeholder:text-wedly-muted hover:border-wedly-accent/50 focus:outline-none focus:ring-2 transition-colors disabled:opacity-60";
const INPUT_OK = "border-wedly-bd focus:border-wedly-accent focus:ring-wedly-accent/30";
const INPUT_BAD = "border-wedly-red focus:border-wedly-red focus:ring-wedly-red/20";
const BTN_BASE =
  "inline-flex items-center justify-center rounded-lg px-4 py-2 min-h-[40px] sm:min-h-[32px] text-[14px] sm:text-[13px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent/30 transition-colors disabled:opacity-60 disabled:cursor-default";
const BTN_PRIMARY = `${BTN_BASE} bg-wedly-accent text-white hover:bg-wedly-accent-hover`;
const BTN_SECONDARY = `${BTN_BASE} bg-white text-wedly-t2 border border-wedly-bd hover:bg-wedly-bg-gray`;

const MSG_STYLE: Record<"ok" | "no" | "info", string> = {
  ok: "bg-wedly-bg-green text-wedly-green-ink",
  no: "bg-wedly-bg-red text-wedly-red-ink",
  info: "bg-wedly-bg-blue text-wedly-accent-ink",
};

function summaryTone(saved: ChecklistSaved | null): string {
  if (!saved) return "text-wedly-accent-ink font-medium";
  const s = saved.report?.status;
  return s === "invalid" || s === "verify-failed" || s === "error" ? "text-wedly-red-ink font-medium" : "text-wedly-green-ink font-medium";
}

function FieldError({ id, text }: { id: string; text?: string }) {
  if (!text) return null;
  return (
    <p id={id} role="alert" className="mt-1 text-[12px] sm:text-[11px] text-wedly-red-ink">
      {text}
    </p>
  );
}

function QuestionSay({ say, bold }: { say: string; bold: readonly string[] }) {
  const segs = splitBoldSegments(say, bold);
  return (
    <>
      {segs.map((s, i) =>
        s.strong ? (
          <strong key={i} className="font-bold text-wedly-navy">
            {s.text}
          </strong>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  );
}

export function ChecklistPanel({ row, client }: { row: Record<string, unknown>; client: ChecklistClient }) {
  const uid = useId();
  const bizno = client.biznoOfRow(row);
  const companyName = companyNameOfRow(row);
  const draftKey = `${String(row._id ?? "")}|${bizno}`;
  const bizRow = useMemo<Record<string, unknown> | null>(() => (bizno ? { "15사업자번호": bizno } : null), [bizno]);

  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState<LoadError>(null);
  const [spec, setSpec] = useState<ChecklistSpec | null>(null);
  const [saved, setSaved] = useState<ChecklistSaved | null>(null);
  const [form, setForm] = useState<ChecklistForm | null>(null);
  const [errs, setErrs] = useState<Errs>(NO_ERRS);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [conflict, setConflict] = useState<Conflict>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const [sheetMenuOpen, setSheetMenuOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const sheetMenuRef = useRef<HTMLDivElement>(null);
  const sheetMenuOpenRef = useRef(false);
  const wasOpenRef = useRef(false);
  const touched = useRef(false);
  const persisted = useRef<{ form: ChecklistForm; fileName: string | null; saved: ChecklistSaved | null } | null>(null);

  useEffect(() => {
    if (!bizRow) return;
    let alive = true;
    void client.loadChecklist(bizRow).then((r) => {
      if (!alive) return;
      if (r.ok) {
        const decision = restoreDecision(readDraft(draftKey, r.spec.version), r.saved);
        setSpec(r.spec);
        setLoadError(null);
        if (decision.kind === "none") {
          touched.current = false;
          setSaved(r.saved);
          setForm(formFromAnswers(r.spec, r.saved?.answers ?? null));
          return;
        }
        const cleanDraftForm = sanitizeFormForSpec(r.spec, decision.draft.form);
        const savedNow = decision.saved;
        touched.current = true;
        persisted.current = { form: cleanDraftForm, fileName: decision.draft.fileName, saved: savedNow };
        setSaved(savedNow);
        setForm(cleanDraftForm);
        setFileName(decision.draft.fileName);
        setRestored(true);
        setOpen(true);
        if (decision.kind === "same") {
          setMsg({ kind: "info", text: DRAFT_RESTORED });
        } else {
          setConflict({ saved: decision.serverSaved });
          setMsg({ kind: "no", text: CONFLICT_TEXT });
        }
      } else {
        setLoadError({ message: r.message, forbidden: r.code === "FORBIDDEN" });
      }
    });
    return () => {
      alive = false;
    };
  }, [bizRow, attempt, draftKey, client]);

  useEffect(() => {
    if (!spec || !form || !touched.current) return;
    const p = persisted.current;
    if (p && p.form === form && p.fileName === fileName && p.saved === saved) return;
    persisted.current = { form, fileName, saved };
    saveDraft(draftKey, { specVersion: spec.version, form, saved, fileName });
  }, [spec, form, fileName, saved, draftKey]);

  const ready = !!bizRow && !!spec && !!form;
  const failed = !!bizRow && !ready && loadError !== null;
  const loading = !!bizRow && !ready && !failed;

  const bodyId = `${uid}-body`;
  const titleId = `${uid}-title`;
  const forbidden = failed && !!loadError?.forbidden;
  const barDisabled = !bizRow || loading || forbidden;

  function onRowClick() {
    if (barDisabled) return;
    if (failed) {
      setLoadError(null);
      setAttempt((n) => n + 1);
      return;
    }
    setOpen(true);
  }

  const menuOpen = open && ready && sheetMenuOpen && busy === null;

  function closeDialog() {
    setSheetMenuOpen(false);
    setOpen(false);
  }

  useEffect(() => {
    sheetMenuOpenRef.current = menuOpen;
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (sheetMenuRef.current && !sheetMenuRef.current.contains(e.target as Node)) {
        setSheetMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [menuOpen]);

  useEffect(() => {
    if (!open || !ready) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        triggerRef.current?.focus();
      }
      return;
    }
    wasOpenRef.current = true;
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      if (sheetMenuOpenRef.current) {
        setSheetMenuOpen(false);
        return;
      }
      closeDialog();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, ready]);

  function clearErrs(keys: readonly string[]) {
    setErrs((prev) => {
      if (!keys.some((k) => k in prev.byField)) return prev;
      const byField = { ...prev.byField };
      for (const k of keys) delete byField[k];
      return { ...prev, byField };
    });
  }

  function edit(keys: readonly string[], fn: (f: ChecklistForm) => ChecklistForm) {
    touched.current = true;
    setForm((f) => (f ? fn(f) : f));
    clearErrs(keys);
  }

  async function onPickFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !bizRow || !spec || busy) return;
    const problem = checkChecklistUploadFile({ name: file.name, size: file.size, type: file.type });
    if (problem) {
      setMsg({ kind: "no", text: problem });
      return;
    }
    setBusy("read");
    setMsg({ kind: "info", text: "사진·파일에서 답을 읽는 중입니다… (최대 30초 정도 걸릴 수 있습니다)" });
    try {
      const prepared = await compressImageIfNeeded(file);
      if (prepared.size > MAX_CHECKLIST_MEDIA_BYTES) {
        setMsg({ kind: "no", text: PHOTO_TOO_BIG });
        return;
      }
      const base64 = await readAsBase64(prepared);
      const r = await client.readChecklistFile(bizRow, base64);
      if (r.ok) {
        touched.current = true;
        setForm(formFromAnswers(spec, r.answers));
        setErrs(NO_ERRS);
        setFileName(file.name);
        setMsg({ kind: "info", text: FILE_DONE });
      } else {
        setMsg({ kind: "no", text: r.errors && r.errors.length > 0 ? r.errors.slice(0, 3).join("\n") : r.message });
      }
    } catch {
      setMsg({ kind: "no", text: FILE_READ_FAILED });
    } finally {
      setBusy(null);
    }
  }

  async function onSave() {
    if (!bizRow || !spec || !form || busy) return;
    const checked = answersFromForm(spec, form);
    if (!checked.ok) {
      const map = fieldErrorMap(checked.fieldErrors, spec);
      setErrs(map);
      setMsg({ kind: "no", text: [map.general, FIX_RED].filter(Boolean).join(" ") });
      return;
    }
    setErrs(NO_ERRS);
    setBusy("save");
    setMsg({ kind: "info", text: "답을 검사하고 저장하는 중입니다…" });
    try {
      const r = await client.saveChecklist(bizRow, checked.answers, fileName, saved?.savedAt ?? null);
      if (r.ok) {
        touched.current = false;
        dropDraft(draftKey);
        setRestored(false);
        setSaved(r.saved);
        setConflict(null);
        setFileName(null);
        setMsg({ kind: "ok", text: SAVED_OK });
        return;
      }
      if (r.code === "CHECKLIST_CHANGED") {
        setConflict({ saved: r.saved ?? null });
        setErrs(NO_ERRS);
        setMsg({ kind: "no", text: CONFLICT_TEXT });
        return;
      }
      const map = fieldErrorMap(r.fieldErrors, spec);
      setErrs(map);
      if (Object.keys(map.byField).length > 0) {
        setMsg({ kind: "no", text: [map.general, FIX_RED].filter(Boolean).join(" ") });
      } else {
        setMsg({ kind: "no", text: r.errors && r.errors.length > 0 ? r.errors.slice(0, 3).join("\n") : r.message });
      }
    } finally {
      setBusy(null);
    }
  }

  async function onSheet(mode: "pdf" | "print") {
    if (!bizRow || !spec || !form || busy) return;
    const checked = answersFromForm(spec, form);
    if (!checked.ok) {
      const map = fieldErrorMap(checked.fieldErrors, spec);
      setErrs(map);
      setMsg({ kind: "no", text: [map.general, FIX_RED].filter(Boolean).join(" ") });
      return;
    }
    setErrs(NO_ERRS);
    setBusy(mode);
    setMsg(null);
    try {
      const payloadAnswers = !touched.current && saved === null ? null : isBlankAnswers(checked.answers) ? null : checked.answers;
      const r = await client.fetchChecklistSheet(bizRow, payloadAnswers, companyName, mode === "print" ? "png" : "pdf");
      if (!r.ok) {
        const map = fieldErrorMap(r.fieldErrors, spec);
        setErrs(map);
        setMsg({ kind: "no", text: Object.keys(map.byField).length > 0 ? [map.general, FIX_RED].filter(Boolean).join(" ") : r.message });
        return;
      }
      if (mode === "pdf") {
        triggerBlobDownload(r.blob, buildChecklistPdfFilename(companyName));
      } else {
        await printPngBlob(r.blob);
      }
    } catch {
      setMsg({ kind: "no", text: mode === "print" ? "인쇄 창을 열지 못했습니다. 다시 시도해 주세요." : "PDF를 내려받지 못했습니다. 다시 시도해 주세요." });
    } finally {
      setBusy(null);
    }
  }

  async function onReloadSaved() {
    if (!bizRow || !spec || !conflict || busy) return;
    if (conflict.saved) {
      touched.current = false;
      dropDraft(draftKey);
      setRestored(false);
      setSaved(conflict.saved);
      setForm(formFromAnswers(spec, conflict.saved.answers));
      setErrs(NO_ERRS);
      setFileName(null);
      setConflict(null);
      setMsg({ kind: "info", text: CONFLICT_LOADED });
      return;
    }
    setBusy("reload");
    setMsg({ kind: "info", text: "저장된 답을 불러오는 중입니다…" });
    try {
      const r = await client.loadChecklist(bizRow);
      if (r.ok) {
        touched.current = false;
        dropDraft(draftKey);
        setRestored(false);
        setSpec(r.spec);
        setSaved(r.saved);
        setForm(formFromAnswers(r.spec, r.saved?.answers ?? null));
        setErrs(NO_ERRS);
        setFileName(null);
        setConflict(null);
        setMsg({ kind: "info", text: CONFLICT_LOADED });
      } else {
        setMsg({ kind: "no", text: r.message });
      }
    } finally {
      setBusy(null);
    }
  }

  function onRevertDraft() {
    if (!spec || busy) return;
    touched.current = false;
    dropDraft(draftKey);
    setRestored(false);
    setForm(formFromAnswers(spec, saved?.answers ?? null));
    setErrs(NO_ERRS);
    setFileName(null);
    setMsg(null);
  }

  function renderQuestionBody(q: ChecklistQuestion, errId: string, bad: boolean) {
    if (!form) return null;
    const keys = [q.id, ...q.cells];
    if (q.type === "one" && q.options) {
      return (
        <div role="group" className="flex flex-wrap gap-1.5">
          {q.options.map((opt) => {
            const on = isOptionSelected(opt, form);
            return (
              <button
                key={opt.label}
                type="button"
                aria-pressed={on}
                disabled={busy !== null}
                onClick={() => edit(keys, (f) => pickOne(f, q, opt))}
                className={[
                  "min-h-[40px] sm:min-h-[30px] px-3 rounded-lg border text-[14px] sm:text-[13px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent/40 disabled:opacity-60",
                  on ? "bg-wedly-accent border-wedly-accent text-white font-medium" : "bg-white border-wedly-bd text-wedly-t2 hover:bg-wedly-bg-blue/30",
                ].join(" ")}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      );
    }

    if (q.type === "many" && q.options) {
      const grid = q.options.length > 5;
      return (
        <div className={grid ? "grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-0.5" : "flex flex-wrap gap-x-4 gap-y-1"}>
          {q.options.map((opt) => {
            const on = isOptionSelected(opt, form);
            return (
              <label
                key={opt.label}
                className={`flex items-center gap-2 min-h-[40px] sm:min-h-[30px] min-w-0 cursor-pointer text-[14px] sm:text-[13px] ${opt.alone ? "text-wedly-t2" : "text-wedly-t1"}`}
              >
                <input
                  type="checkbox"
                  checked={on}
                  disabled={busy !== null}
                  onChange={() => edit(keys, (f) => toggleMany(f, q, opt))}
                  className="h-4 w-4 shrink-0 accent-wedly-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent/30"
                />
                <span className="min-w-0 break-words">{opt.label}</span>
              </label>
            );
          })}
        </div>
      );
    }

    if (q.type === "int") {
      const cellId = q.cells[0];
      return (
        <span className="inline-flex items-center gap-1.5 text-[14px] sm:text-[13px] text-wedly-t2">
          {q.before && <span>{q.before}</span>}
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={3}
            value={form.intText[cellId] ?? ""}
            disabled={busy !== null}
            aria-invalid={bad}
            aria-describedby={bad ? errId : undefined}
            onChange={(e) => {
              const v = e.target.value;
              edit(keys, (f) => setIntText(f, cellId, v));
            }}
            className={`${INPUT_BASE} ${bad ? INPUT_BAD : INPUT_OK} w-[76px] text-right`}
          />
          {q.after && <span>{q.after}</span>}
        </span>
      );
    }

    if (q.type === "months") {
      const cellId = q.cells[0];
      const yr = q.years ?? { min: 0, max: 10, unit: "년" };
      const mr = q.months ?? { min: 0, max: 11, unit: "개월" };
      return (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="inline-flex items-center gap-1.5 text-[14px] sm:text-[13px] text-wedly-t2">
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={3}
              value={form.ymText[cellId]?.years ?? ""}
              disabled={busy !== null}
              aria-label={yr.unit}
              aria-invalid={bad}
              aria-describedby={bad ? errId : undefined}
              onChange={(e) => {
                const v = e.target.value;
                edit(keys, (f) => setMonthsText(f, cellId, "years", v));
              }}
              className={`${INPUT_BASE} ${bad ? INPUT_BAD : INPUT_OK} w-[64px] text-right`}
            />
            <span>{yr.unit}</span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={3}
              value={form.ymText[cellId]?.months ?? ""}
              disabled={busy !== null}
              aria-label={mr.unit}
              aria-invalid={bad}
              aria-describedby={bad ? errId : undefined}
              onChange={(e) => {
                const v = e.target.value;
                edit(keys, (f) => setMonthsText(f, cellId, "months", v));
              }}
              className={`${INPUT_BASE} ${bad ? INPUT_BAD : INPUT_OK} w-[64px] text-right`}
            />
            <span>{mr.unit}</span>
          </span>
          {(q.options ?? []).map((opt) => {
            const on = isOptionSelected(opt, form);
            return (
              <label key={opt.label} className="inline-flex items-center gap-2 min-h-[40px] sm:min-h-[30px] cursor-pointer text-[14px] sm:text-[13px] text-wedly-t2">
                <input
                  type="checkbox"
                  checked={on}
                  disabled={busy !== null}
                  onChange={() => edit(keys, (f) => toggleMonthsOption(f, cellId, opt))}
                  className="h-4 w-4 shrink-0 accent-wedly-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent/30"
                />
                <span>{opt.label}</span>
              </label>
            );
          })}
        </div>
      );
    }

    return null;
  }

  const reportNote =
    saved && saved.report?.message && (saved.report.status === "invalid" || saved.report.status === "error") ? saved.report.message : null;
  const sheetBusy = busy === "pdf" || busy === "print";

  const isUnwritten = ready && !saved;
  const isSaved = ready && !!saved;
  const barTone = isUnwritten
    ? "bg-gradient-to-r from-wedly-accent to-wedly-accent-hover hover:from-wedly-accent-hover hover:to-wedly-accent-active text-white cursor-pointer focus-visible:ring-white/70"
    : isSaved
      ? "bg-wedly-bg-green/25 hover:bg-wedly-bg-green/40 border-b border-wedly-bd-green text-wedly-navy cursor-pointer focus-visible:ring-wedly-accent/40"
      : failed
        ? [
            "bg-wedly-bg-red/35 border-b border-wedly-bd-red text-wedly-navy focus-visible:ring-wedly-accent/40",
            forbidden ? "cursor-default" : "hover:bg-wedly-bg-red/55 cursor-pointer",
          ].join(" ")
        : "bg-wedly-bg-gray/60 border-b border-wedly-bd text-wedly-navy cursor-default focus-visible:ring-wedly-accent/40";
  const iconTone = isUnwritten
    ? "bg-white/20 text-white"
    : isSaved
      ? "bg-wedly-bg-green/75 text-wedly-green-ink"
      : failed
        ? "bg-wedly-bg-red text-wedly-red-ink"
        : "bg-wedly-bd/60 text-wedly-t2";
  const subText = !bizRow
    ? "사업자번호가 있어야 적을 수 있습니다"
    : isUnwritten
      ? "방문·상담 내용을 입력해 주세요"
      : isSaved
        ? summaryLine(saved)
        : failed
          ? loadError?.message || "체크리스트를 불러오지 못했습니다"
          : "불러오는 중…";
  const subTone = isUnwritten
    ? "text-white"
    : isSaved
      ? summaryTone(saved)
      : failed
        ? "text-wedly-red-ink font-medium"
        : "text-wedly-t2";

  return (
    <div className="min-w-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={onRowClick}
        disabled={barDisabled}
        aria-haspopup={ready ? "dialog" : undefined}
        className={[
          "group w-full px-3 sm:px-6 py-2.5 min-h-[48px] flex items-center justify-between gap-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset",
          barTone,
        ].join(" ")}
      >
        <span className="flex items-center gap-2.5 flex-wrap min-w-0">
          <span aria-hidden="true" className={`w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0 ${iconTone}`}>
            {isSaved ? (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            ) : (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
                <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                <path d="m9 14 2 2 4-4" />
              </svg>
            )}
          </span>
          <span className={`text-[14px] font-bold tracking-[-0.01em] leading-tight shrink-0 ${isUnwritten ? "text-white" : "text-wedly-navy"}`}>
            기업인증제도 체크리스트
          </span>
          {isUnwritten && (
            <span className="rounded-full bg-wedly-bg-yellow text-wedly-t1 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap shrink-0">
              미작성
            </span>
          )}
          {isSaved && (
            <span className="rounded-full bg-wedly-bg-green/80 text-wedly-green-ink px-2 py-0.5 text-[11px] font-bold whitespace-nowrap shrink-0">
              작성 완료
            </span>
          )}
          <span className={`text-[12px] leading-snug break-keep break-words min-w-0 ${subTone}`}>{subText}</span>
        </span>
        {isUnwritten && (
          <span className="inline-flex items-center gap-1 rounded-lg bg-white text-wedly-accent-ink group-hover:bg-wedly-bg-gray px-3.5 py-1.5 text-[12px] font-bold whitespace-nowrap shrink-0 shadow-[0_2px_6px_rgba(10,34,68,0.16)] transition-colors">
            <span>입력하기</span>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true" className="shrink-0">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </span>
        )}
        {isSaved && (
          <span className="inline-flex items-center gap-1 rounded-lg bg-white border border-wedly-bd-green text-wedly-green-ink group-hover:bg-wedly-bg-green/20 px-3 py-1.5 text-[12px] font-bold whitespace-nowrap shrink-0 transition-colors">
            <span>보기 · 수정</span>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true" className="shrink-0">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </span>
        )}
        {failed && !forbidden && (
          <span className="inline-flex items-center rounded-lg bg-white border border-wedly-bd-red text-wedly-red-ink px-2.5 py-1 text-[12px] font-semibold whitespace-nowrap shrink-0">
            다시 시도
          </span>
        )}
        {loading && <span aria-hidden className="shrink-0 w-4 h-4 border-2 border-wedly-bd border-t-wedly-accent rounded-full animate-spin" />}
      </button>

      {ready && open && spec && form && typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/45 p-3 sm:p-6"
            onClick={closeDialog}
          >
            <div
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              tabIndex={-1}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden rounded-wedly-card border border-wedly-bd bg-white shadow-wedly-overlay animate-modal-in focus:outline-none"
            >
              <div className="px-5 py-3.5 border-b border-wedly-bd/60 bg-white flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <h2 id={titleId} className="m-0 text-wedly-section font-semibold text-wedly-t1 shrink-0">
                    기업인증제도 체크리스트
                  </h2>
                  {companyName && (
                    <span className="text-[12px] text-wedly-muted truncate">{companyName}</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={closeDialog}
                  aria-label="닫기"
                  className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-wedly-t2 hover:text-wedly-t1 hover:bg-wedly-bg-gray transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent shrink-0 text-lg leading-none"
                >
                  ×
                </button>
              </div>

              <div className="px-5 py-2.5 border-b border-wedly-bd/40 bg-wedly-bg-gray/40 flex flex-wrap items-center gap-2 shrink-0">
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  className="hidden"
                  onChange={(e) => void onPickFile(e)}
                />
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => fileInput.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-wedly-bd-blue bg-wedly-bg-blue/40 hover:bg-wedly-bg-blue/70 px-3 py-1.5 min-h-[40px] sm:min-h-[32px] text-[13px] sm:text-[12px] font-semibold text-wedly-accent-ink transition-colors disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent/30"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
                    <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                    <circle cx="12" cy="13" r="3" />
                  </svg>
                  <span>{busy === "read" ? "사진 읽는 중…" : "사진·PDF로 채우기"}</span>
                </button>
                <div ref={sheetMenuRef} className="relative">
                  <button
                    type="button"
                    className={`${BTN_SECONDARY} inline-flex items-center gap-1.5`}
                    disabled={busy !== null}
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    onClick={() => setSheetMenuOpen((v) => !v)}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
                      <path d="M6 9V2h12v7" />
                      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                      <rect x="6" y="14" width="12" height="8" />
                    </svg>
                    <span>{sheetBusy ? "만드는 중…" : "PDF · 인쇄"}</span>
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      className={`shrink-0 transition-transform ${menuOpen ? "rotate-180" : ""}`}
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                  {menuOpen && (
                    <div
                      role="menu"
                      aria-label="PDF 다운로드 및 인쇄"
                      className="absolute left-0 top-full mt-1.5 z-20 w-52 rounded-xl border border-wedly-bd bg-white p-1.5 shadow-wedly-overlay"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        disabled={busy !== null}
                        onClick={() => {
                          setSheetMenuOpen(false);
                          void onSheet("pdf");
                        }}
                        className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-wedly-t1 hover:bg-wedly-bg-blue/40 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent/30"
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-wedly-accent-ink">
                          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                          <polyline points="7 10 12 15 17 10" />
                          <line x1="12" y1="15" x2="12" y2="3" />
                        </svg>
                        <span className="min-w-0">
                          <span className="block font-semibold leading-tight text-wedly-navy">PDF 다운로드</span>
                          <span className="block text-[11px] text-wedly-muted mt-0.5">질문지 PDF 파일 저장</span>
                        </span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={busy !== null}
                        onClick={() => {
                          setSheetMenuOpen(false);
                          void onSheet("print");
                        }}
                        className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-wedly-t1 hover:bg-wedly-bg-blue/40 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent/30"
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-wedly-t2">
                          <path d="M6 9V2h12v7" />
                          <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                          <rect x="6" y="14" width="12" height="8" />
                        </svg>
                        <span className="min-w-0">
                          <span className="block font-semibold leading-tight text-wedly-navy">인쇄</span>
                          <span className="block text-[11px] text-wedly-muted mt-0.5">종이 질문지 바로 출력</span>
                        </span>
                      </button>
                    </div>
                  )}
                </div>
                {sheetBusy && <span className="sr-only">문서를 만드는 중입니다</span>}
              </div>

              <div id={bodyId} className="flex-1 overflow-y-auto px-5 py-4 grid gap-4 min-w-0">
                {reportNote && (
                  <p className="m-0 rounded-lg px-3 py-2 text-[13px] sm:text-[12px] whitespace-pre-line bg-wedly-bg-red text-wedly-red-ink">{reportNote}</p>
                )}

                <div
                  className={
                    spec.header.length > 2
                      ? "grid gap-3 grid-cols-1 sm:grid-cols-2 md:grid-cols-4 min-w-0"
                      : "grid gap-3 grid-cols-1 sm:grid-cols-2 min-w-0"
                  }
                >
                  {spec.header.map((head) => {
                    const id = head.id;
                    const inputId = `${uid}-${id}`;
                    const errId = `${inputId}-err`;
                    const bad = !!errs.byField[id];
                    return (
                      <div key={id} className="grid gap-1 min-w-0 content-start">
                        <label htmlFor={inputId} className="text-[13px] sm:text-[12px] font-medium text-wedly-t2">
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
                            className={`${INPUT_BASE} ${bad ? INPUT_BAD : INPUT_OK} w-full min-w-0`}
                          />
                        ) : (
                          <input
                            id={inputId}
                            type={id === "phone" ? "tel" : "text"}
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
                            className={`${INPUT_BASE} ${bad ? INPUT_BAD : INPUT_OK} w-full min-w-0`}
                          />
                        )}
                        <FieldError id={errId} text={errs.byField[id]} />
                      </div>
                    );
                  })}
                </div>

                <div className="grid gap-3 min-w-0">
                  {spec.groups.map((group) => (
                    <section key={group.id} className="rounded-xl border border-wedly-bd overflow-hidden min-w-0">
                      <div className="px-3.5 py-2 bg-wedly-bg-blue/60 border-b border-wedly-bd flex items-center gap-2 flex-wrap">
                        <h4 className="m-0 text-wedly-sub font-bold text-wedly-navy">{group.title}</h4>
                        <span
                          className={[
                            "inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap",
                            group.everyone
                              ? "bg-white text-wedly-accent-ink border-wedly-bd-blue"
                              : "bg-wedly-bg-yellow text-wedly-t1 border-wedly-gold/50",
                          ].join(" ")}
                        >
                          {group.target}
                        </span>
                      </div>
                      <div className="divide-y divide-wedly-bd/60">
                        {group.questions.map((q) => {
                          const errText = questionError(q, errs.byField);
                          const errId = `${uid}-${q.id}-err`;
                          const bad = !!errText;
                          return (
                            <div key={q.id} className="px-3.5 py-2.5 grid gap-2 min-w-0">
                              <div className="flex items-start gap-2.5 min-w-0">
                                <span className="w-5 h-5 mt-0.5 rounded-full bg-wedly-navy text-white text-[11px] font-semibold inline-flex items-center justify-center shrink-0">
                                  {q.no}
                                </span>
                                <p className="m-0 text-[14px] sm:text-[13px] font-medium text-wedly-t1 leading-snug break-words min-w-0">
                                  <QuestionSay say={q.say} bold={q.bold} />
                                </p>
                              </div>
                              <div className="pl-7 min-w-0">
                                {renderQuestionBody(q, errId, bad)}
                                <FieldError id={errId} text={errText} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              </div>

              <div className="px-5 py-3 border-t border-wedly-bd/60 bg-wedly-bg-gray/30 flex flex-col gap-2 shrink-0">
                <p
                  role="status"
                  aria-live="polite"
                  className={msg ? `m-0 rounded-lg px-3 py-2 text-[13px] sm:text-[12px] whitespace-pre-line break-words ${MSG_STYLE[msg.kind]}` : "sr-only"}
                >
                  {msg?.text ?? ""}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {conflict && (
                      <button type="button" className={BTN_SECONDARY} disabled={busy !== null} onClick={() => void onReloadSaved()}>
                        저장된 답 불러오기
                      </button>
                    )}
                    {restored && !conflict && (
                      <button type="button" className={BTN_SECONDARY} disabled={busy !== null} onClick={onRevertDraft}>
                        저장된 답으로 되돌리기
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className={BTN_SECONDARY} onClick={closeDialog}>
                      닫기
                    </button>
                    <button type="button" className={BTN_PRIMARY} disabled={busy !== null} onClick={() => void onSave()}>
                      저장하고 리포트 만들기
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
