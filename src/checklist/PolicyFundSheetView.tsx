"use client";

// 정책자금 체크리스트 v2.2 전용 PDF 동일 양식 입력 화면(노션 NO.1051).
// A4 1장 PDF 정본(WEDLY_정책자금_체크리스트_v2.2.pdf)과 동일한 3개 구역·7열 가로 대출 표·2열 구역 배치를 그대로 제공한다.
// 모든 값 저장·검증 계약(form.values · form.intText · form.rows.loans)은 기존 공용 상태(form-state · rows)를 그대로 사용한다.
import { useEffect, useRef } from "react";
import type { ChecklistForm } from "./form-state";
import { isOptionSelected, pickIntOption, pickOne, questionError, setIntText, toggleMany } from "./form-state";
import { afterAnswer } from "./follow";
import { FieldError, onlyDigits, type QuestionCtx } from "./ChecklistRows";
import {
  FREE_TEXT_MAX,
  addRow,
  isRowsQuestion,
  joinMonth,
  pickRowOption,
  removeRow,
  rowErrorKey,
  setRowText,
  splitManyValues,
  splitMonth,
  toggleRowMany,
  type FormRow,
  type RowsQuestion,
} from "./rows";
import type { ChecklistOption, ChecklistQuestion, ChecklistRowField, ChecklistSpec } from "./types";

const FOCUS_RING = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-wedly-accent focus-visible:outline-offset-1";

/** PDF 문서와 동일한 5개 나라돈(정책기관) 체크 목록 — 일반 은행·캐피탈이면 비워 둔다. */
const PDF_POLICY_AGENCIES: readonly { value: string; label: string }[] = [
  { value: "kodit", label: "신보" },
  { value: "kibo", label: "기보" },
  { value: "creditFoundation", label: "지역" },
  { value: "kosmes", label: "중진" },
  { value: "semas", label: "소진" },
];

const PDF_NATURE_OPTIONS: readonly { value: string; label: string }[] = [
  { value: "credit", label: "신용·보증" },
  { value: "collateral", label: "담보" },
  { value: "facility", label: "시설·설비" },
  { value: "card", label: "카드·할부" },
];

/** 정책자금 v2.2 PDF 동일 시트 레이아웃 대상인지 판별한다. 기업인증·구버전(v1·v2)은 기존 화면을 유지한다. */
export function isPolicyFundSheetV22(spec: ChecklistSpec): boolean {
  if (spec.kind !== "policy-fund" || spec.version !== "policy-fund-v2.2") return false;
  const loanGroup = spec.groups.find((g) => g.id === "loan");
  const creditGroup = spec.groups.find((g) => g.id === "credit");
  const matchGroup = spec.groups.find((g) => g.id === "matching");
  if (!loanGroup || !creditGroup || !matchGroup) return false;
  const loansQ = loanGroup.questions.find(isRowsQuestion);
  return Boolean(loansQ && loansQ.list === "loans" && loansQ.fields.length >= 6);
}

/** PDF의 □ 체크박스와 동일한 모양의 접근성 토글 버튼. */
function SheetCheck({
  label,
  checked,
  disabled,
  onClick,
  compact = false,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onClick: () => void;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      disabled={disabled}
      onClick={onClick}
      className={[
        "inline-flex items-center gap-1.5 rounded px-1 py-0.5 text-left cursor-pointer disabled:cursor-default disabled:opacity-60 transition-colors",
        compact ? "text-[12px] leading-[1.35]" : "text-[13px] leading-[1.4]",
        checked ? "text-wedly-navy font-semibold" : "text-wedly-t1 hover:text-wedly-navy",
        FOCUS_RING,
      ].join(" ")}
    >
      <span
        aria-hidden="true"
        className={[
          "inline-flex items-center justify-center rounded-[3px] border shrink-0 transition-colors",
          compact ? "w-3.5 h-3.5" : "w-4 h-4",
          checked ? "bg-wedly-accent border-wedly-accent text-white" : "bg-white border-wedly-bd-blue",
        ].join(" ")}
      >
        {checked && (
          <svg width={compact ? 10 : 11} height={compact ? 10 : 11} viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2.2 6.2 4.8 8.8 9.8 3.2" />
          </svg>
        )}
      </span>
      <span className="whitespace-nowrap">{label}</span>
    </button>
  );
}

function QBadge({ no }: { no: number }) {
  return (
    <span className="w-[20px] h-[20px] rounded-full bg-wedly-navy text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0">
      {no}
    </span>
  );
}

function SheetNumInput({
  value,
  maxDigits,
  widthClass,
  disabled,
  bad,
  ariaLabel,
  placeholder,
  onText,
}: {
  value: string;
  maxDigits: number;
  widthClass: string;
  disabled: boolean;
  bad: boolean;
  ariaLabel: string;
  placeholder?: string;
  onText: (next: string) => void;
}) {
  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={value}
      disabled={disabled}
      placeholder={placeholder}
      aria-label={ariaLabel}
      aria-invalid={bad}
      onChange={(e) => {
        const next = onlyDigits(e.target.value);
        if (next === value || (next.length > maxDigits && next.length >= value.length)) return;
        onText(next);
      }}
      className={[
        "h-7 rounded border bg-white px-1.5 text-[12px] text-right text-wedly-t1 placeholder:text-wedly-muted transition-colors disabled:bg-wedly-bg-gray/40 disabled:text-wedly-muted",
        bad ? "border-wedly-red" : "border-wedly-bd hover:border-wedly-bd-blue",
        widthClass,
        FOCUS_RING,
      ].join(" ")}
    />
  );
}

function LoanTableRow({
  q,
  index,
  line,
  ctx,
  rowRef,
}: {
  q: RowsQuestion;
  index: number;
  line: FormRow;
  ctx: QuestionCtx;
  rowRef?: React.RefObject<HTMLTableRowElement | null>;
}) {
  const { busy, edit, resetErrs, byField } = ctx;
  const fieldById = new Map<string, ChecklistRowField>(q.fields.map((f) => [f.id, f]));
  const errOf = (fid: string) => byField[rowErrorKey(q, index, fid)];
  const keysOf = (fid: string) => [rowErrorKey(q, index, fid), q.list, ...(q.when ? [q.when.cell] : [])];
  const editLoanRow = (fid: string, fn: (f: ChecklistForm) => ChecklistForm, how?: "pick") =>
    edit(
      keysOf(fid),
      (f) => {
        const next = fn(f);
        if (q.when && next.values[q.when.cell] !== q.when.value) {
          return { ...next, values: { ...next.values, [q.when.cell]: q.when.value } };
        }
        return next;
      },
      how,
    );

  const whoVal = line.who ?? "";
  const lenderVal = line.lender ?? "";
  const agencyVal = line.agency ?? "";
  const { year, month } = splitMonth(line.borrowedAt ?? "");
  const borrowedRaw = line.borrowed ?? "";
  const borrowedUnknown = borrowedRaw === "unknown";
  const borrowedNum = borrowedUnknown ? "" : borrowedRaw;
  const leftRaw = line.left ?? "";
  const leftSame = leftRaw === "same";
  const leftUnknown = leftRaw === "unknown";
  const leftNum = leftSame || leftUnknown ? "" : leftRaw;
  const natureSelected = new Set(splitManyValues(line.nature ?? ""));
  const rateVal = line.rate7 ?? "";

  const label = `${q.rowLabel ?? "대출"} ${index + 1}`;
  const natureField = fieldById.get("nature");
  const hasNatureUnknown = natureSelected.has("unknown") || Boolean(natureField?.options?.some((o) => o.value === "unknown") && natureSelected.has("unknown"));

  return (
    <tr ref={rowRef} aria-label={label} className="border-t border-wedly-bd/70 align-top hover:bg-wedly-bg-blue/15 transition-colors">
      {/* 1. # 번호 + 삭제 */}
      <td className="px-1.5 py-2 text-center border-r border-wedly-bd/60 bg-wedly-bg-gray/25">
        <div className="text-[13px] font-bold text-wedly-navy leading-tight">{index + 1}</div>
        <button
          type="button"
          aria-label={`${label} 지우기`}
          title={`${label} 지우기`}
          disabled={busy}
          onClick={() => {
            edit([], (f) => removeRow(f, q, index));
            resetErrs();
          }}
          className={`mt-1 inline-flex items-center justify-center w-5 h-5 rounded text-[11px] text-wedly-t3 hover:bg-wedly-bg-red hover:text-wedly-red-ink cursor-pointer disabled:cursor-default ${FOCUS_RING}`}
        >
          ×
        </button>
      </td>

      {/* 2. 명의 (대표 / 회사) */}
      <td className="px-2 py-2 border-r border-wedly-bd/60">
        <div className="flex flex-col gap-0.5">
          <SheetCheck
            compact
            label="대표"
            checked={whoVal === "owner"}
            disabled={busy}
            onClick={() => editLoanRow("who", (f) => pickRowOption(f, q, index, "who", "owner"), "pick")}
          />
          <SheetCheck
            compact
            label="회사"
            checked={whoVal === "company"}
            disabled={busy}
            onClick={() => editLoanRow("who", (f) => pickRowOption(f, q, index, "who", "company"), "pick")}
          />
        </div>
        <FieldError id={`${ctx.uid}-${index}-who-err`} text={errOf("who")} className="mt-1 text-[11px] text-wedly-red-ink" />
      </td>

      {/* 3. 어디서 빌렸나요? / 나라돈(해당 시) */}
      <td className="px-2 py-2 border-r border-wedly-bd/60">
        <input
          type="text"
          autoComplete="off"
          maxLength={FREE_TEXT_MAX}
          value={lenderVal}
          placeholder="은행·보증·캐피탈명"
          aria-label={`${label} 어디서 빌렸나요?`}
          aria-invalid={!!errOf("lender")}
          disabled={busy}
          onChange={(e) => {
            const v = e.target.value;
            editLoanRow("lender", (f) => setRowText(f, q, index, "lender", v));
          }}
          className={[
            "w-full h-7 rounded border bg-white px-2 text-[12px] text-wedly-t1 placeholder:text-wedly-muted transition-colors disabled:bg-wedly-bg-gray/40",
            errOf("lender") ? "border-wedly-red" : "border-wedly-bd hover:border-wedly-bd-blue",
            FOCUS_RING,
          ].join(" ")}
        />
        <div className="mt-1 flex flex-wrap items-center gap-x-1 gap-y-0.5">
          {PDF_POLICY_AGENCIES.map((ag) => (
            <SheetCheck
              key={ag.value}
              compact
              label={ag.label}
              checked={agencyVal === ag.value}
              disabled={busy}
              onClick={() => editLoanRow("agency", (f) => pickRowOption(f, q, index, "agency", ag.value), "pick")}
            />
          ))}
          {agencyVal === "other" && (
            <SheetCheck
              compact
              label="그 밖"
              checked
              disabled={busy}
              onClick={() => editLoanRow("agency", (f) => pickRowOption(f, q, index, "agency", "other"), "pick")}
            />
          )}
        </div>
        <FieldError id={`${ctx.uid}-${index}-lender-err`} text={errOf("lender") ?? errOf("agency")} className="mt-1 text-[11px] text-wedly-red-ink" />
      </td>

      {/* 4. 시기 (년·월) */}
      <td className="px-2 py-2 border-r border-wedly-bd/60">
        <div className="flex items-center justify-center gap-1 pt-1">
          <SheetNumInput
            value={year}
            maxDigits={4}
            widthClass="w-[50px]"
            disabled={busy}
            bad={!!errOf("borrowedAt")}
            ariaLabel={`${label} 대출 년도`}
            placeholder="2024"
            onText={(v) => editLoanRow("borrowedAt", (f) => setRowText(f, q, index, "borrowedAt", joinMonth(v, month)))}
          />
          <span className="text-[12px] text-wedly-t3 font-semibold">.</span>
          <SheetNumInput
            value={month}
            maxDigits={2}
            widthClass="w-[34px]"
            disabled={busy}
            bad={!!errOf("borrowedAt")}
            ariaLabel={`${label} 대출 월`}
            placeholder="05"
            onText={(v) => editLoanRow("borrowedAt", (f) => setRowText(f, q, index, "borrowedAt", joinMonth(year, v)))}
          />
        </div>
        <FieldError id={`${ctx.uid}-${index}-at-err`} text={errOf("borrowedAt")} className="mt-1 text-[11px] text-wedly-red-ink" />
      </td>

      {/* 5. 얼마를 빌렸나요? (최초 / 남음) */}
      <td className="px-2 py-2 border-r border-wedly-bd/60">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1">
            <span className="text-[11px] font-semibold text-wedly-t2 w-[24px] shrink-0">최초</span>
            <SheetNumInput
              value={borrowedNum}
              maxDigits={8}
              widthClass="w-[74px]"
              disabled={busy}
              bad={!!errOf("borrowed")}
              ariaLabel={`${label} 최초 빌린 금액(만원)`}
              onText={(v) => editLoanRow("borrowed", (f) => setRowText(f, q, index, "borrowed", v))}
            />
            <span className="text-[11px] text-wedly-t2 shrink-0">만원</span>
            <SheetCheck
              compact
              label="모름"
              checked={borrowedUnknown}
              disabled={busy}
              onClick={() => editLoanRow("borrowed", (f) => pickRowOption(f, q, index, "borrowed", "unknown"), "pick")}
            />
          </div>
          <div className="flex items-center gap-1 flex-wrap">
            <span className="text-[11px] font-semibold text-wedly-t2 w-[24px] shrink-0">남음</span>
            <SheetNumInput
              value={leftNum}
              maxDigits={8}
              widthClass="w-[62px]"
              disabled={busy}
              bad={!!errOf("left")}
              ariaLabel={`${label} 지금 남은 금액(만원)`}
              onText={(v) => editLoanRow("left", (f) => setRowText(f, q, index, "left", v))}
            />
            <span className="text-[11px] text-wedly-t2 shrink-0">만</span>
            <SheetCheck
              compact
              label="그대로"
              checked={leftSame}
              disabled={busy}
              onClick={() => editLoanRow("left", (f) => pickRowOption(f, q, index, "left", "same"), "pick")}
            />
            <SheetCheck
              compact
              label="모름"
              checked={leftUnknown}
              disabled={busy}
              onClick={() => editLoanRow("left", (f) => pickRowOption(f, q, index, "left", "unknown"), "pick")}
            />
          </div>
        </div>
        <FieldError id={`${ctx.uid}-${index}-amt-err`} text={errOf("borrowed") ?? errOf("left")} className="mt-1 text-[11px] text-wedly-red-ink" />
      </td>

      {/* 6. 대출 성격 (중복) */}
      <td className="px-2 py-2 border-r border-wedly-bd/60">
        <div className="grid grid-cols-2 gap-x-1 gap-y-0.5">
          {PDF_NATURE_OPTIONS.map((opt) => (
            <SheetCheck
              key={opt.value}
              compact
              label={opt.label}
              checked={natureSelected.has(opt.value)}
              disabled={busy}
              onClick={() => editLoanRow("nature", (f) => toggleRowMany(f, q, index, "nature", opt.value), "pick")}
            />
          ))}
        </div>
        {hasNatureUnknown && (
          <div className="mt-0.5">
            <SheetCheck
              compact
              label="모름"
              checked={natureSelected.has("unknown")}
              disabled={busy}
              onClick={() => editLoanRow("nature", (f) => toggleRowMany(f, q, index, "nature", "unknown"), "pick")}
            />
          </div>
        )}
        <FieldError id={`${ctx.uid}-${index}-nature-err`} text={errOf("nature")} className="mt-1 text-[11px] text-wedly-red-ink" />
      </td>

      {/* 7. 연이자 7%↑ */}
      <td className="px-2 py-2">
        <div className="flex flex-col gap-0.5">
          <SheetCheck
            compact
            label="7% 이상"
            checked={rateVal === "gte7"}
            disabled={busy}
            onClick={() => editLoanRow("rate7", (f) => pickRowOption(f, q, index, "rate7", "gte7"), "pick")}
          />
          <div className="flex items-center gap-1">
            <SheetCheck
              compact
              label="미만"
              checked={rateVal === "lt7"}
              disabled={busy}
              onClick={() => editLoanRow("rate7", (f) => pickRowOption(f, q, index, "rate7", "lt7"), "pick")}
            />
            <SheetCheck
              compact
              label="모름"
              checked={rateVal === "unknown"}
              disabled={busy}
              onClick={() => editLoanRow("rate7", (f) => pickRowOption(f, q, index, "rate7", "unknown"), "pick")}
            />
          </div>
        </div>
        <FieldError id={`${ctx.uid}-${index}-rate-err`} text={errOf("rate7")} className="mt-1 text-[11px] text-wedly-red-ink" />
      </td>
    </tr>
  );
}

/** 구역 2·3의 개별 질문 블록(PDF 2열 시트 스타일). */
function SheetQuestion({ q, ctx, subtitle }: { q: ChecklistQuestion; ctx: QuestionCtx; subtitle?: string }) {
  const { form, busy, edit, byField, uid } = ctx;
  const keys = [q.id, ...q.cells];
  const errText = questionError(q, byField);
  const errId = `${uid}-${q.id}-err`;

  const renderOptions = (opts: readonly ChecklistOption[], mode: "one" | "many") => (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
      {opts.map((opt) => {
        const on = isOptionSelected(opt, form);
        return (
          <SheetCheck
            key={opt.label}
            label={opt.label}
            checked={on}
            disabled={busy}
            onClick={() =>
              edit(
                keys,
                (f) => afterAnswer(ctx.spec, mode === "one" ? pickOne(f, q, opt) : toggleMany(f, q, opt), q),
                "pick",
              )
            }
          />
        );
      })}
    </div>
  );

  const renderScoreInt = () => {
    const cellId = q.cells[0];
    const opts = q.options ?? [];
    const unknown = !!q.unknown && form.values[cellId] === "unknown";
    const numVal = unknown ? "" : (form.intText[cellId] ?? "");
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <span className="inline-flex items-center gap-1">
          <SheetNumInput
            value={numVal}
            maxDigits={4}
            widthClass="w-[68px]"
            disabled={busy}
            bad={!!errText}
            ariaLabel={q.say}
            onText={(v) => edit(keys, (f) => setIntText(f, cellId, v))}
          />
          {q.after && <span className="text-[12px] font-medium text-wedly-t2">{q.after}</span>}
        </span>
        {opts.map((opt) => {
          const on = isOptionSelected(opt, form);
          return (
            <SheetCheck
              key={opt.label}
              label={opt.label}
              checked={on}
              disabled={busy}
              onClick={() => edit(keys, (f) => pickIntOption(f, q, opt), "pick")}
            />
          );
        })}
      </div>
    );
  };

  return (
    <div role="group" aria-label={q.say} className="min-w-0">
      <div className="flex items-center gap-2 mb-1.5 flex-wrap">
        <QBadge no={q.no} />
        <span className="text-[13px] font-bold text-wedly-navy">{q.say}</span>
        {subtitle && <span className="text-[11px] text-wedly-t3">{subtitle}</span>}
      </div>
      <div className="pl-[28px]">
        {q.type === "one" && q.options && renderOptions(q.options, "one")}
        {q.type === "many" && q.options && renderOptions(q.options, "many")}
        {q.type === "int" && renderScoreInt()}
        <FieldError id={errId} text={errText} className="mt-1 text-[11px] text-wedly-red-ink" />
      </div>
    </div>
  );
}

export function PolicyFundSheetView({ spec, form, ctx }: { spec: ChecklistSpec; form: ChecklistForm; ctx: QuestionCtx }) {
  const { busy, edit, byField } = ctx;
  const loanGroup = spec.groups.find((g) => g.id === "loan")!;
  const creditGroup = spec.groups.find((g) => g.id === "credit")!;
  const matchGroup = spec.groups.find((g) => g.id === "matching")!;

  const hasLoanQ = loanGroup.questions.find((q) => q.id === "hasLoan");
  const loanCountQ = loanGroup.questions.find((q) => q.id === "loanCount");
  const loansQ = loanGroup.questions.find(isRowsQuestion)!;

  const lines = form.rows?.[loansQ.list] ?? [];
  const lastRowRef = useRef<HTMLTableRowElement | null>(null);
  const justAdded = useRef(false);

  useEffect(() => {
    if (!justAdded.current) return;
    justAdded.current = false;
    const tr = lastRowRef.current;
    if (!tr) return;
    tr.scrollIntoView?.({ block: "nearest" });
    // 첫 열(# · 지우기 버튼)은 건너뛰고 바로 입력 칸(어디서 빌렸나요?)에 초점을 맞춘다.
    const firstInput =
      tr.querySelector<HTMLElement>("td:nth-child(3) input") ?? tr.querySelector<HTMLElement>("td:nth-child(2) button");
    firstInput?.focus?.();
  }, [lines.length]);

  const canAdd = lines.length < (loansQ.maxRows ?? 50);
  const addText = ["+", loansQ.addLabel ?? "대출 추가"].filter(Boolean).join(" ");
  const loanCountCell = loanCountQ?.cells[0] ?? "loan.count";
  const loanCountShown = !loanCountQ?.when || form.values[loanCountQ.when.cell] === loanCountQ.when.value;
  const loanCountText = loanCountShown ? (form.intText[loanCountCell] ?? "") : "";
  const hasLoanOpts = hasLoanQ?.options ?? [];
  const loansListErr = byField[loansQ.list];

  const creditLeft = creditGroup.questions.slice(0, 3);
  const creditRight = creditGroup.questions.slice(3);

  return (
    <div className="grid gap-3.5 min-w-0">
      {/* 구역 1: 정책자금 · 빌린 돈 전체 목록 (PDF 7열 표 동일) */}
      <section className="rounded-xl border border-wedly-bd-blue/80 overflow-hidden bg-white">
        <div className="px-4 py-2 bg-wedly-bg-blue/70 border-b border-wedly-bd-blue/60 flex flex-wrap items-center justify-between gap-2">
          <h4 className="m-0 text-wedly-sub font-bold text-wedly-navy">{loanGroup.title}</h4>
          <span className="text-[12px] font-medium text-wedly-accent-ink">모든 대출을 한 줄씩 빠짐없이 기입 · 남은 금액 모르면 최초 금액만</span>
        </div>

        {/* 1번: 지금 갚고 있는 대출(빌린 돈)이 있나요? — PDF처럼 오른쪽에 있음(총 ___ 건) · 없음 · 모름 한 줄 배치 */}
        {hasLoanQ && (
          <div className="px-4 py-2.5 border-b border-wedly-bd/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <QBadge no={hasLoanQ.no} />
                <span className="text-[13px] font-bold text-wedly-navy">{hasLoanQ.say}</span>
              </div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                {hasLoanOpts.map((opt) => {
                  const on = isOptionSelected(opt, form);
                  const isYes = opt.set["loan.has"] === "yes";
                  return (
                    <span key={opt.label} className="inline-flex items-center gap-1.5">
                      <SheetCheck
                        label={opt.label}
                        checked={on}
                        disabled={busy}
                        onClick={() => edit([hasLoanQ.id, ...hasLoanQ.cells], (f) => afterAnswer(spec, pickOne(f, hasLoanQ, opt), hasLoanQ), "pick")}
                      />
                      {isYes && loanCountQ && (
                        <span className="inline-flex items-center gap-1 text-[12px] text-wedly-t2">
                          <span>(총</span>
                          <SheetNumInput
                            value={loanCountText}
                            maxDigits={2}
                            widthClass="w-[42px]"
                            disabled={busy}
                            bad={!!byField[loanCountCell]}
                            ariaLabel={loanCountQ.say}
                            onText={(v) =>
                              edit([loanCountQ.id, loanCountCell, "loan.has"], (f) => {
                                const next = setIntText(f, loanCountCell, v);
                                return v !== "" && next.values["loan.has"] !== "yes"
                                  ? { ...next, values: { ...next.values, "loan.has": "yes" } }
                                  : next;
                              })
                            }
                          />
                          <span>건)</span>
                        </span>
                      )}
                    </span>
                  );
                })}
              </div>
            </div>
            <FieldError
              id={`${ctx.uid}-hasLoan-err`}
              text={byField["loan.has"] ?? byField[loanCountCell]}
              className="mt-1 pl-[28px] text-[11px] text-wedly-red-ink"
            />
          </div>
        )}

        {/* 2번: 있는 대출을 아래 표에 한 줄씩 모두 적어 주세요. + 7열 가로 표 */}
        <div className="px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <QBadge no={loansQ.no} />
            <span className="text-[13px] font-bold text-wedly-navy">{loansQ.say}</span>
            <span className="text-[11px] text-wedly-t3">(은행·정책자금·보증·캐피탈·카드론 등 구분 없이 전부 기입)</span>
          </div>

          <div className="overflow-x-auto rounded-lg border border-wedly-bd">
            <table className="w-full min-w-[960px] border-collapse text-left">
              <thead>
                <tr className="bg-wedly-bg-blue/45 text-[12px] font-bold text-wedly-navy">
                  <th className="w-[42px] px-1.5 py-2 text-center border-r border-wedly-bd/60">#</th>
                  <th className="w-[72px] px-2 py-2 border-r border-wedly-bd/60">명의</th>
                  <th className="min-w-[235px] px-2 py-2 border-r border-wedly-bd/60">어디서 빌렸나요? / 나라돈(해당 시)</th>
                  <th className="w-[116px] px-2 py-2 text-center border-r border-wedly-bd/60">시기(년·월)</th>
                  <th className="min-w-[230px] px-2 py-2 border-r border-wedly-bd/60">얼마를 빌렸나요? (최초 / 남음)</th>
                  <th className="w-[172px] px-2 py-2 border-r border-wedly-bd/60">대출 성격 (중복)</th>
                  <th className="w-[122px] px-2 py-2">연이자 7%↑</th>
                </tr>
              </thead>
              <tbody>
                {lines.length === 0 ? (
                  <tr className="border-t border-wedly-bd/70">
                    <td colSpan={7} className="px-3 py-4 text-center text-[12px] text-wedly-t3">
                      등록된 대출이 없습니다. 오른쪽 아래 「{addText}」 버튼을 눌러 대출을 입력할 수 있습니다.
                    </td>
                  </tr>
                ) : (
                  lines.map((line, index) => (
                    <LoanTableRow
                      key={index}
                      q={loansQ}
                      index={index}
                      line={line}
                      ctx={ctx}
                      rowRef={index === lines.length - 1 ? lastRowRef : undefined}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>

          <FieldError id={`${ctx.uid}-loans-err`} text={loansListErr} className="mt-1.5 text-[12px] text-wedly-red-ink" />

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="m-0 text-[11px] text-wedly-t3">
              ※ 나라돈: 정책자금·보증서 대출이면 해당 기관 체크 (일반 은행·캐피탈이면 비워 두기) · 6건 초과 시 아래 버튼으로 최대 50건까지 계속 추가
            </p>
            {canAdd && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  justAdded.current = true;
                  edit([], (f) => addRow(f, loansQ));
                }}
                className={`inline-flex items-center gap-1 rounded-lg border border-dashed border-wedly-bd-blue bg-white px-3.5 py-1.5 text-[13px] font-semibold text-wedly-accent-ink hover:bg-wedly-bg-blue/40 cursor-pointer disabled:cursor-default disabled:opacity-60 transition-colors ${FOCUS_RING}`}
              >
                {addText}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 구역 2: 정책자금 · 못 갚은 돈 · 신용 · 세금 (PDF 동일 2열 배치) */}
      <section className="rounded-xl border border-wedly-bd-blue/80 overflow-hidden bg-white">
        <div className="px-4 py-2 bg-wedly-bg-blue/70 border-b border-wedly-bd-blue/60 flex flex-wrap items-center justify-between gap-2">
          <h4 className="m-0 text-wedly-sub font-bold text-wedly-navy">{creditGroup.title}</h4>
          <span className="text-[12px] font-medium text-wedly-accent-ink">심사 결격 및 한도 산정 필수 항목</span>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-wedly-bd/50">
          <div className="px-4 py-3 space-y-3 min-w-0">
            {creditLeft.map((q) => (
              <SheetQuestion key={q.id} q={q} ctx={ctx} />
            ))}
          </div>
          <div className="px-4 py-3 space-y-3 min-w-0">
            {creditRight.map((q) => (
              <SheetQuestion
                key={q.id}
                q={q}
                ctx={ctx}
                subtitle={q.id === "score" ? "(모르면 구간 체크)" : undefined}
              />
            ))}
          </div>
        </div>
      </section>

      {/* 구역 3: 정책자금 · 맞춤 자금 매칭 (PDF 동일 2열 배치) */}
      <section className="rounded-xl border border-wedly-bd-blue/80 overflow-hidden bg-white">
        <div className="px-4 py-2 bg-wedly-bg-blue/70 border-b border-wedly-bd-blue/60 flex flex-wrap items-center justify-between gap-2">
          <h4 className="m-0 text-wedly-sub font-bold text-wedly-navy">{matchGroup.title}</h4>
          <span className="text-[12px] font-medium text-wedly-accent-ink">시설 · 담보 · 대환 · 특화 자금 누락 방지</span>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-3 px-4 py-3">
          {matchGroup.questions.map((q) => (
            <SheetQuestion key={q.id} q={q} ctx={ctx} />
          ))}
        </div>
      </section>
    </div>
  );
}
