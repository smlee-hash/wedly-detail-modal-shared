"use client";

// 체크리스트 바 하나와 창 하나의 상태·흐름(노션 NO.818·NO.1003) — 불러오기·임시 저장·저장·채우기·PDF·충돌·새로 불러오기.
// 종류마다 다른 값은 CHECKLIST_KIND_CONFIG 에서만 읽는다. 화면 조각은 ChecklistBar·ChecklistDialog 가 그린다.
import { useCallback, useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import type { ChecklistBarState } from "./ChecklistBar";
import type { EditFn } from "./ChecklistRows";
import type { ChecklistKindConfig } from "./kinds";
import { panelStyles } from "./panel-styles";
import type { ChecklistKind, ChecklistSaved, ChecklistShared, ChecklistSpec } from "./types";
import { compressImageIfNeeded, printPngBlob, readAsBase64, triggerBlobDownload } from "./browser-files";
import { companyNameOfRow, type ChecklistClient } from "./client";
import { dropDraft, readDraft, restoreDecision, saveDraft } from "./draft";
import {
  MAX_CHECKLIST_MEDIA_BYTES,
  answersFromForm,
  applySharedValues,
  buildChecklistPdfFilename,
  checkChecklistUploadFile,
  fieldErrorMap,
  formForServer,
  formFromAnswers,
  isBlankAnswers,
  mergeAnswersIntoForm,
  sanitizeFormForSpec,
  summaryLine,
  type ChecklistForm,
} from "./form-state";
import { dropBlankRows, screenRowErrors } from "./rows";
import { changedShared } from "./shared-cells";

export type PanelMsg = { kind: "ok" | "no" | "info"; text: string } | null;
export type PanelErrs = { byField: Record<string, string>; general: string };
export type PanelBusy = "save" | "read" | "reload" | "pdf" | "print" | null;
type Conflict = { saved: ChecklistSaved | null; shared: ChecklistShared | null } | null;
type LoadError = { message: string; forbidden: boolean } | null;
type Persisted = { form: ChecklistForm; fileName: string | null; saved: ChecklistSaved | null; sharedAt: string | null };

const NO_ERRS: PanelErrs = { byField: {}, general: "" };
const FIX_RED = "빨간 글씨 칸을 고친 뒤 다시 눌러 주세요.";
const FILE_DONE = "사진·파일에서 답을 채웠습니다 — 원본과 한 번 더 확인한 뒤 저장해 주세요.";
const FILE_READ_FAILED = "사진·파일을 읽지 못했습니다. 다시 선택해 주세요.";
const PHOTO_TOO_BIG = "사진 크기가 5MB를 넘습니다 — 용량을 줄여 다시 올려 주세요.";
const CONFLICT_TEXT = "그 사이 다른 사람이 저장했습니다. 새로 저장된 내용을 불러온 뒤 다시 고쳐 주세요.";
const CONFLICT_LOADED = "다른 사람이 저장한 내용을 불러왔습니다. 확인한 뒤 저장해 주세요.";
const DRAFT_RESTORED = "저장하지 않은 입력을 되살렸습니다. 확인한 뒤 저장해 주세요.";

export type PanelOptions = {
  row: Record<string, unknown>;
  config: ChecklistKindConfig;
  client: ChecklistClient;
  /** 바 묶음이 정한다 — 창은 한 번에 하나만 열린다. */
  open: boolean;
  requestOpen: (kind: ChecklistKind, how: "auto" | "user") => void;
  onClose: (kind: ChecklistKind) => void;
  onSaved: (kind: ChecklistKind) => void;
  register: (kind: ChecklistKind, refresh: (() => void) | null) => void;
};

/** 창·바가 받아 쓰는 값 묶음 — 반환 값에서 그대로 뽑아 두 곳이 어긋나지 않게 한다. */
export type PanelController = ReturnType<typeof useChecklistPanel>;

/** 칸 오류가 있으면 안내 문구를 덧붙인다. */
function fixText(map: PanelErrs): string {
  return [map.general, FIX_RED].filter(Boolean).join(" ");
}

/** 서버가 준 오류 글 — 항목별 글이 있으면 앞의 셋만, 없으면 대표 글. */
function errorText(r: { errors?: string[]; message: string }): string {
  return r.errors && r.errors.length > 0 ? r.errors.slice(0, 3).join("\n") : r.message;
}

function isReportFailure(saved: ChecklistSaved | null): boolean {
  const s = saved?.report?.status;
  return s === "invalid" || s === "verify-failed" || s === "error";
}

export function useChecklistPanel({ row, config, client, open, requestOpen, onClose, onSaved, register }: PanelOptions) {
  const kind = config.kind;
  const styles = panelStyles(config.size);
  const uid = useId();
  const bizno = client.biznoOfRow(row);
  const companyName = companyNameOfRow(row);
  const draftKey = `${kind}|${String(row._id ?? "")}|${bizno}`;
  const hasBiz = bizno !== "";
  const previewDialog = config.dialog === "preview";

  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState<LoadError>(null);
  const [spec, setSpec] = useState<ChecklistSpec | null>(null);
  const [saved, setSaved] = useState<ChecklistSaved | null>(null);
  const [sharedAt, setSharedAt] = useState<string | null>(null);
  const [form, setForm] = useState<ChecklistForm | null>(null);
  const [errs, setErrs] = useState<PanelErrs>(NO_ERRS);
  const [msg, setMsg] = useState<PanelMsg>(null);
  const [busy, setBusy] = useState<PanelBusy>(null);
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
  const persisted = useRef<Persisted | null>(null);
  const mounted = useRef(true);
  /** 저장·다시 불러오기를 할 때마다 올린다 — 그 전에 보낸 새로 불러오기 응답은 버린다. */
  const epoch = useRef(0);
  /** 서버가 마지막으로 알려 준 공유 값 — 「되돌리기」가 쓴다. */
  const sharedValues = useRef<ChecklistShared | null>(null);
  /** 승인 시안 창(preview)을 닫을 때마다 올린다 — 닫기 전에 보낸 저장·읽기 응답이 버린 답을 되살리지 않게 한다. */
  const session = useRef(0);
  /** 지금 값 — row 는 앱마다 업체를 정하는 칸이 달라(사업자번호·줄 번호) 통째로 통로에 넘긴다. 새 객체로 와도 다시 부르지 않게 ref 로 읽는다. */
  const latest = useRef({ spec, form, saved, row, conflict, restored });

  useEffect(() => {
    latest.current = { spec, form, saved, row, conflict, restored };
  });

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!hasBiz) return;
    let alive = true;
    void client.loadChecklist(latest.current.row).then((r) => {
      if (!alive) return;
      if (!r.ok) {
        setLoadError({ message: r.message, forbidden: r.code === "FORBIDDEN" });
        return;
      }
      epoch.current += 1;
      const shared = r.shared ?? null;
      const decision = restoreDecision(readDraft(draftKey, r.spec.version), r.saved, shared?.at ?? null);
      sharedValues.current = shared;
      setSpec(r.spec);
      setLoadError(null);
      if (decision.kind === "none") {
        touched.current = false;
        setSaved(r.saved);
        setSharedAt(shared?.at ?? null);
        setForm(formForServer(r.spec, r.saved, shared));
        return;
      }
      const cleanDraftForm = sanitizeFormForSpec(r.spec, decision.draft.form);
      // 충돌이면 저장 때 보낼 공유 시각도 초안의 것을 쓴다 — 서버의 새 시각을 보내면 덮어쓰게 된다.
      const baseSharedAt = decision.kind === "same" ? (shared?.at ?? null) : (decision.draft.sharedAt ?? null);
      touched.current = true;
      persisted.current = { form: cleanDraftForm, fileName: decision.draft.fileName, saved: decision.saved, sharedAt: baseSharedAt };
      setSaved(decision.saved);
      setSharedAt(baseSharedAt);
      setForm(cleanDraftForm);
      setFileName(decision.draft.fileName);
      setRestored(true);
      requestOpen(kind, "auto");
      if (decision.kind === "same") setMsg({ kind: "info", text: DRAFT_RESTORED });
      else {
        setConflict({ saved: decision.serverSaved, shared });
        setMsg({ kind: "no", text: CONFLICT_TEXT });
      }
    });
    return () => {
      alive = false;
    };
  }, [hasBiz, attempt, draftKey, client, kind, requestOpen]);

  useEffect(() => {
    if (!spec || !form || !touched.current) return;
    const p = persisted.current;
    if (p && p.form === form && p.fileName === fileName && p.saved === saved && p.sharedAt === sharedAt) return;
    persisted.current = { form, fileName, saved, sharedAt };
    saveDraft(draftKey, { specVersion: spec.version, form, saved, ...(sharedAt === null ? {} : { sharedAt }), fileName });
  }, [spec, form, fileName, saved, sharedAt, draftKey]);

  // 다른 종류를 저장하면 바 묶음이 부른다 — 함께 쓰는 칸(체납)이 바뀌었을 수 있어 서버 기록을 다시 읽는다.
  const refresh = useCallback(() => {
    if (!hasBiz) return;
    const cur = latest.current;
    if (!cur.spec || !cur.form) {
      setLoadError(null);
      setAttempt((n) => n + 1);
      return;
    }
    const mine = epoch.current;
    void client.loadChecklist(cur.row).then((r) => {
      if (!r.ok || !mounted.current || mine !== epoch.current) return;
      const now = latest.current;
      const nowSpec = now.spec;
      if (!nowSpec || !now.form) return;
      const shared = r.shared ?? null;
      if (now.conflict) return setConflict({ saved: r.saved, shared }); // 충돌을 고르기 전에는 폼도 저장 기준도 그대로 둔다
      if (!touched.current) {
        sharedValues.current = shared;
        setSpec(r.spec);
        setSaved(r.saved);
        setSharedAt(shared?.at ?? null);
        setForm(formForServer(r.spec, r.saved, shared));
        return;
      }
      if ((now.saved?.savedAt ?? null) !== (r.saved?.savedAt ?? null)) return;
      // 저장 기록도 함께 바꾼다 — 서버가 함께 쓰는 답을 덮어 준 새 기록이라, 옛 것을 두면 「되돌리기」가 옛 답을 되살린다.
      // 폼에는 정말 바뀐 답만 덮는다 — 시각만 새로워진 답까지 덮으면 저장하지 않은 답이 사라진다.
      const changed = changedShared(nowSpec, { saved: now.saved, shared: sharedValues.current }, { saved: r.saved, shared });
      sharedValues.current = shared;
      setSaved(r.saved);
      setForm((f) => (f ? applySharedValues(nowSpec, f, changed) : f));
      setSharedAt(shared?.at ?? null);
    });
  }, [hasBiz, client]);

  useEffect(() => {
    register(kind, refresh);
    return () => register(kind, null);
  }, [kind, refresh, register]);

  const ready = hasBiz && !!spec && !!form;
  const failed = hasBiz && !ready && loadError !== null;
  const loading = hasBiz && !ready && !failed;
  const forbidden = failed && !!loadError?.forbidden;
  const isSaved = ready && !!saved;
  const dialogOpen = open && ready;
  const menuOpen = dialogOpen && sheetMenuOpen && busy === null;

  // 「저장했습니다.」는 방금 저장한 그 창에서만 맞는 글이다 — 창을 새로 열거나 답을 또 고치면 지운다(다른 안내는 아직 맞으니 둔다).
  // 닫을 때가 아니라 열 때 지운다 — 저장 응답이 닫은 뒤에 와도 다시 연 창에 남지 않게.
  const dropSavedNotice = useCallback(() => setMsg((m) => (m?.kind === "ok" ? null : m)), []);

  // 승인 시안 창은 닫으면 저장하지 않은 답을 버린다 — 다음에 열면 마지막 저장본(그 사이 다른 사람이 저장했으면 그 저장본)이 보인다.
  const discardUnsaved = useCallback(() => {
    const { spec: nowSpec, saved: nowSaved, conflict: nowConflict } = latest.current;
    session.current += 1;
    touched.current = false;
    dropDraft(draftKey);
    setRestored(false);
    setErrs(NO_ERRS);
    setMsg(null);
    setFileName(null);
    setConflict(null);
    if (!nowSpec) return;
    if (nowConflict && !nowConflict.saved && !nowConflict.shared) {
      setAttempt((n) => n + 1);
      return;
    }
    const base = nowConflict ?? { saved: nowSaved, shared: sharedValues.current };
    epoch.current += 1;
    sharedValues.current = base.shared;
    setSaved(base.saved);
    setSharedAt(base.shared?.at ?? null);
    setForm(formForServer(nowSpec, base.saved, base.shared));
  }, [draftKey]);

  const closeDialog = useCallback(() => {
    setSheetMenuOpen(false);
    if (previewDialog) discardUnsaved();
    onClose(kind);
  }, [onClose, kind, previewDialog, discardUnsaved]);

  function onBarClick() {
    if (!hasBiz || loading || forbidden) return;
    if (failed) {
      setLoadError(null);
      setAttempt((n) => n + 1);
      return;
    }
    if (previewDialog) {
      setMsg(null);
      setErrs(NO_ERRS);
    } else dropSavedNotice();
    requestOpen(kind, "user");
  }

  useEffect(() => {
    sheetMenuOpenRef.current = menuOpen;
    if (!menuOpen || previewDialog) return;
    const onPointerDown = (e: MouseEvent) => {
      if (sheetMenuRef.current && !sheetMenuRef.current.contains(e.target as Node)) setSheetMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [menuOpen, previewDialog]);

  // 창이 열리면 창으로 초점을 옮기고 ESC 로 닫는다(classic 은 메뉴가 열려 있으면 메뉴부터). 닫히면 초점을 바로 돌려 놓는다.
  useEffect(() => {
    if (!dialogOpen) {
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
      if (sheetMenuOpenRef.current && !previewDialog) setSheetMenuOpen(false);
      else closeDialog();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [dialogOpen, closeDialog, previewDialog]);

  // 승인 시안 창은 선택지·네모를 고를 때만 알림 줄을 지운다(글자 입력·줄 더하기·지우기로는 남는다). 충돌·되살림 안내는 단추와 함께 남긴다.
  const edit = useCallback<EditFn>((keys, fn, how) => {
    touched.current = true;
    if (!previewDialog) dropSavedNotice();
    else if (how === "pick" && !latest.current.conflict && !latest.current.restored) setMsg(null);
    setForm((f) => (f ? fn(f) : f));
    setErrs((prev) => {
      if (!keys.some((k) => k in prev.byField)) return prev;
      const byField = { ...prev.byField };
      for (const k of keys) delete byField[k];
      return { ...prev, byField };
    });
  }, [dropSavedNotice, previewDialog]);

  const resetErrs = useCallback(() => setErrs(NO_ERRS), []);

  /** 저장·PDF 전 화면 검사 — 통과하면 빈 줄을 폼에서 먼저 지워 서버 오류의 줄 번호가 화면 줄과 맞게 한다(빈 줄을 남기는 질문은 screenRowErrors 가 맞춘다). */
  function check() {
    if (!spec || !form) return null;
    const checked = answersFromForm(spec, form);
    if (!checked.ok) {
      const map = fieldErrorMap(checked.fieldErrors, spec);
      setErrs(map);
      setMsg({ kind: "no", text: fixText(map) });
      return null;
    }
    const cleaned = dropBlankRows(spec, form);
    if (cleaned !== form) setForm(cleaned);
    setErrs(NO_ERRS);
    return checked.answers;
  }

  async function onPickFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !hasBiz || !spec || busy) return;
    const problem = checkChecklistUploadFile({ name: file.name, size: file.size, type: file.type });
    if (problem) {
      setMsg({ kind: "no", text: problem });
      return;
    }
    setBusy("read");
    setMsg({ kind: "info", text: "사진·파일에서 답을 읽는 중입니다… (최대 30초 정도 걸릴 수 있습니다)" });
    const mine = session.current;
    try {
      const prepared = await compressImageIfNeeded(file);
      if (session.current !== mine) return;
      if (prepared.size > MAX_CHECKLIST_MEDIA_BYTES) {
        setMsg({ kind: "no", text: PHOTO_TOO_BIG });
        return;
      }
      const base64 = await readAsBase64(prepared);
      const r = await client.readChecklistFile(row, base64);
      if (session.current !== mine) return;
      if (r.ok) {
        touched.current = true;
        setForm((f) => (config.fill === "merge" && f ? mergeAnswersIntoForm(spec, f, r.answers) : formFromAnswers(spec, r.answers)));
        setErrs(NO_ERRS);
        setFileName(file.name);
        setMsg({ kind: "info", text: FILE_DONE });
      } else {
        setMsg({ kind: "no", text: errorText(r) });
      }
    } catch {
      if (session.current === mine) setMsg({ kind: "no", text: FILE_READ_FAILED });
    } finally {
      setBusy(null);
    }
  }

  async function onSave() {
    if (!hasBiz || !spec || !form || busy) return;
    const answers = check();
    if (!answers) return;
    setBusy("save");
    setMsg({ kind: "info", text: "답을 검사하고 저장하는 중입니다…" });
    epoch.current += 1;
    const mine = session.current;
    try {
      const r = await client.saveChecklist(row, answers, fileName, saved?.savedAt ?? null, sharedAt);
      // 응답 전에 창을 닫았으면(승인 시안 창) 폼은 이미 버렸다 — 저장됐으면 그 저장본을 폼에 놓고, 실패면 다음 저장이 다시 알린다.
      if (session.current !== mine) {
        if (!r.ok) return;
        epoch.current += 1;
        sharedValues.current = null;
        setSaved(r.saved);
        setSharedAt(null);
        setForm(formForServer(spec, r.saved, null));
        onSaved(kind);
        return;
      }
      if (r.ok) {
        epoch.current += 1;
        touched.current = false;
        dropDraft(draftKey);
        sharedValues.current = null;
        setRestored(false);
        setSaved(r.saved);
        setSharedAt(null);
        setConflict(null);
        setFileName(null);
        setMsg({ kind: "ok", text: config.savedMessage });
        onSaved(kind);
        return;
      }
      if (r.code === "CHECKLIST_CHANGED") {
        setConflict({ saved: r.saved ?? null, shared: r.shared ?? null });
        setErrs(NO_ERRS);
        setMsg({ kind: "no", text: CONFLICT_TEXT });
        return;
      }
      const map = fieldErrorMap(screenRowErrors(spec, form, r.fieldErrors), spec);
      setErrs(map);
      setMsg({ kind: "no", text: Object.keys(map.byField).length > 0 ? fixText(map) : errorText(r) });
    } finally {
      setBusy(null);
    }
  }

  async function onSheet(mode: "pdf" | "print") {
    if (!hasBiz || !spec || !form || busy) return;
    const answers = check();
    if (!answers) return;
    setBusy(mode);
    setMsg(null);
    const mine = session.current;
    try {
      const untouched = !touched.current && saved === null && sharedAt === null;
      const payloadAnswers = untouched || isBlankAnswers(answers) ? null : answers;
      const r = await client.fetchChecklistSheet(row, payloadAnswers, companyName, mode === "print" ? "png" : "pdf");
      if (!r.ok) {
        if (session.current !== mine) return;
        const map = fieldErrorMap(screenRowErrors(spec, form, r.fieldErrors), spec);
        setErrs(map);
        setMsg({ kind: "no", text: Object.keys(map.byField).length > 0 ? fixText(map) : r.message });
        return;
      }
      if (mode === "pdf") {
        triggerBlobDownload(r.blob, buildChecklistPdfFilename(companyName, undefined, config.pdfName));
      } else {
        await printPngBlob(r.blob);
      }
    } catch {
      if (session.current !== mine) return;
      setMsg({ kind: "no", text: mode === "print" ? "인쇄 창을 열지 못했습니다. 다시 시도해 주세요." : "PDF를 내려받지 못했습니다. 다시 시도해 주세요." });
    } finally {
      setBusy(null);
    }
  }

  /** 서버 기록을 화면에 통째로 반영한다 — 손댄 것·임시 저장·파일 이름·충돌 표시를 모두 지운다. */
  function applyServer(nextSpec: ChecklistSpec, nextSaved: ChecklistSaved | null, shared: ChecklistShared | null) {
    epoch.current += 1;
    touched.current = false;
    dropDraft(draftKey);
    sharedValues.current = shared;
    setRestored(false);
    setSpec(nextSpec);
    setSaved(nextSaved);
    setSharedAt(shared?.at ?? null);
    setForm(formForServer(nextSpec, nextSaved, shared));
    setErrs(NO_ERRS);
    setFileName(null);
    setConflict(null);
    setMsg({ kind: "info", text: CONFLICT_LOADED });
  }

  async function onReloadSaved() {
    if (!hasBiz || !spec || !conflict || busy) return;
    if (conflict.saved || conflict.shared) return applyServer(spec, conflict.saved, conflict.shared);
    setBusy("reload");
    setMsg({ kind: "info", text: "저장된 답을 불러오는 중입니다…" });
    try {
      const r = await client.loadChecklist(row);
      if (r.ok) {
        applyServer(r.spec, r.saved, r.shared ?? null);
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
    setForm(formForServer(spec, saved, sharedValues.current));
    setErrs(NO_ERRS);
    setFileName(null);
    setMsg(null);
  }

  const barState: ChecklistBarState = !hasBiz ? "nobiz" : loading ? "loading" : forbidden ? "forbidden" : failed ? "failed" : isSaved ? "saved" : "new";
  const barSubText = !hasBiz
    ? "사업자번호가 있어야 적을 수 있습니다"
    : ready
      ? isSaved
        ? summaryLine(saved)
        : "방문·상담 내용을 입력해 주세요"
      : failed
        ? loadError?.message || "체크리스트를 불러오지 못했습니다"
        : "불러오는 중…";

  return {
    config,
    styles,
    uid,
    titleId: `${uid}-title`,
    bodyId: `${uid}-body`,
    triggerRef,
    dialogRef,
    fileInput,
    sheetMenuRef,
    companyName,
    barState,
    barSubText,
    reportFailed: isReportFailure(saved),
    onBarClick,
    dialogOpen,
    spec,
    form,
    errs,
    msg,
    busy,
    hasConflict: conflict !== null,
    restored,
    menuOpen,
    reportNote: saved && saved.report?.message && (saved.report.status === "invalid" || saved.report.status === "error") ? saved.report.message : null,
    // 숫자 칸이 쉼표·빈칸을 빼 주고 자릿수·폭을 max 로 정하는 것은 큰 창(정책자금)뿐이다 — 기업인증 숫자 칸은 지금 그대로.
    digitsOnly: config.size === "large",
    closeDialog,
    /** 창 바깥 막을 눌렀을 때 — 승인 시안 창은 닫지 않는다. */
    onBackdrop: previewDialog ? undefined : closeDialog,
    toggleMenu: () => setSheetMenuOpen((v) => !v),
    closeMenu: () => setSheetMenuOpen(false),
    edit,
    resetErrs,
    onPickFile,
    onSheet,
    onSave,
    onReloadSaved,
    onRevertDraft,
  };
}
