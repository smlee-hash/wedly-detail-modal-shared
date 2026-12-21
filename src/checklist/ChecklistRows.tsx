"use client";

// 여러 줄 질문(rows, 정책자금)의 줄 카드와 「+ 대출 추가」(노션 NO.1003 · NO.1051 v2.2).
// v2.2 확장: text · one · many · int(숫자 + 그대로/모름 선택지) · month 모두 지원, 6건 제한 없이 즉시 추가·입력.
import { useEffect, useRef, type ReactNode } from "react";
import type { ChecklistRowField, ChecklistSpec } from "./types";
import type { PanelStyles } from "./panel-styles";
import type { ChecklistForm } from "./form-state";
import {
  addRow,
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

/** how 「pick」 = 선택지·네모를 고른 손길 — 승인 시안 창은 이때만 알림 줄을 지운다. */
export type EditFn = (keys: readonly string[], fn: (f: ChecklistForm) => ChecklistForm, how?: "pick") => void;

/** 질문 칸들이 함께 받는 값 — 화면 상태는 부르는 쪽(훅)이 갖는다. */
export type QuestionCtx = {
  /** 질문지 — 「예」를 누르면 이어지는 줄 질문에 빈 줄을 여는 데 쓴다. */
  spec: ChecklistSpec;
  form: ChecklistForm;
  /** 저장·읽기 중이면 모든 입력과 줄 단추를 잠근다. */
  busy: boolean;
  styles: PanelStyles;
  /** 숫자 칸이 숫자 아닌 글자를 바로 지우고(최대 8자리) 폭을 질문의 max 로 정하는가 — 정책자금 승인 시안. */
  digitsOnly: boolean;
  byField: Record<string, string>;
  uid: string;
  edit: EditFn;
  /** 줄을 지우면 줄 번호가 밀려 오류 표시를 모두 지운다. */
  resetErrs: () => void;
};

const DEFAULT_DIGITS = 3;
const MAX_DIGITS = 8;
const WIDE_MAX = 9999;

export function onlyDigits(text: string): string {
  return text.replace(/\D/g, "");
}

export function FieldError({ id, text, className }: { id: string; text?: string; className: string }) {
  if (!text) return null;
  return (
    <p id={id} role="alert" className={className}>
      {text}
    </p>
  );
}

type IntInputProps = {
  styles: PanelStyles;
  digitsOnly: boolean;
  value: string;
  max?: number;
  disabled: boolean;
  bad: boolean;
  errId: string;
  onText: (text: string) => void;
};

export function IntInput({ styles, digitsOnly, value, max, disabled, bad, errId, onText }: IntInputProps) {
  const width = digitsOnly && max !== undefined && max > WIDE_MAX ? "w-[104px]" : "w-[76px]";
  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={digitsOnly ? undefined : DEFAULT_DIGITS}
      value={value}
      disabled={disabled}
      aria-invalid={bad}
      aria-describedby={bad ? errId : undefined}
      onChange={(e) => {
        const next = digitsOnly ? onlyDigits(e.target.value) : e.target.value;
        if (!digitsOnly || next.length <= MAX_DIGITS) onText(next);
      }}
      className={`${styles.input} ${bad ? styles.inputBad : styles.inputOk} ${width} text-right`}
    />
  );
}

type CellProps = { q: RowsQuestion; index: number; field: ChecklistRowField; line: FormRow; ctx: QuestionCtx };

function RowText({ q, index, field, line, ctx, bad, errId }: CellProps & { bad: boolean; errId: string }) {
  const { busy, styles, edit } = ctx;
  const keys = [rowErrorKey(q, index, field.id), q.list];
  return (
    <input
      type="text"
      autoComplete="off"
      maxLength={40}
      placeholder={field.hint ?? ""}
      value={line[field.id] ?? ""}
      disabled={busy}
      aria-invalid={bad}
      aria-describedby={bad ? errId : undefined}
      onChange={(e) => edit(keys, (f) => setRowText(f, q, index, field.id, e.target.value))}
      className={`${styles.input} ${bad ? styles.inputBad : styles.inputOk} w-full`}
    />
  );
}

function RowOne({ q, index, field, line, ctx }: CellProps) {
  const { busy, styles, edit } = ctx;
  const keys = [rowErrorKey(q, index, field.id), q.list];
  return (
    <div className={styles.chips}>
      {(field.options ?? []).map((opt) => {
        const on = (line[field.id] ?? "") === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={on}
            disabled={busy}
            onClick={() => edit(keys, (f) => pickRowOption(f, q, index, field.id, opt.value), "pick")}
            className={on ? styles.chipOn : styles.chipOff}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function RowMany({ q, index, field, line, ctx }: CellProps) {
  const { busy, styles, edit } = ctx;
  const keys = [rowErrorKey(q, index, field.id), q.list];
  const picked = splitManyValues(line[field.id] ?? "");
  return (
    <div className={styles.chips}>
      {(field.options ?? []).map((opt) => {
        const on = picked.includes(opt.value);
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={on}
            disabled={busy}
            onClick={() => edit(keys, (f) => toggleRowMany(f, q, index, field.id, opt.value), "pick")}
            className={on ? styles.chipOn : styles.chipOff}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function RowMonth({ q, index, field, line, ctx, bad, errId }: CellProps & { bad: boolean; errId: string }) {
  const { busy, styles, digitsOnly, edit } = ctx;
  const keys = [rowErrorKey(q, index, field.id), q.list];
  const { year, month } = splitMonth(line[field.id] ?? "");
  const cls = `${styles.input} ${bad ? styles.inputBad : styles.inputOk} text-right`;
  const put = (nextYear: string, nextMonth: string) => {
    const text = joinMonth(onlyDigits(nextYear), onlyDigits(nextMonth));
    edit(keys, (f) => setRowText(f, q, index, field.id, text));
  };
  return (
    <span className={styles.unit}>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={4}
        aria-label="년"
        value={year}
        disabled={busy}
        aria-invalid={bad}
        aria-describedby={bad ? errId : undefined}
        onChange={(e) => put(e.target.value, month)}
        className={`${cls} ${digitsOnly ? "w-[76px]" : "w-[64px]"}`}
      />
      <span>년</span>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={2}
        aria-label="월"
        value={month}
        disabled={busy}
        aria-invalid={bad}
        aria-describedby={bad ? errId : undefined}
        onChange={(e) => put(year, e.target.value)}
        className={`${cls} ${digitsOnly ? "w-[76px]" : "w-[48px]"}`}
      />
      <span>월</span>
    </span>
  );
}

function RowInt({ q, index, field, line, ctx, bad, errId }: CellProps & { bad: boolean; errId: string }) {
  const { busy, styles, digitsOnly, edit } = ctx;
  const keys = [rowErrorKey(q, index, field.id), q.list];
  const raw = line[field.id] ?? "";
  const opts = field.options ?? [];
  const isSpecial = opts.some((o) => o.value === raw);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className={styles.unit}>
        <IntInput
          styles={styles}
          digitsOnly={digitsOnly}
          value={isSpecial ? "" : raw}
          max={field.max}
          disabled={busy}
          bad={bad}
          errId={errId}
          onText={(v) => edit(keys, (f) => setRowText(f, q, index, field.id, v))}
        />
        {field.after && <span>{field.after}</span>}
      </span>
      {opts.length > 0 && (
        <div className={styles.chips}>
          {opts.map((opt) => {
            const on = raw === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={on}
                disabled={busy}
                onClick={() => edit(keys, (f) => pickRowOption(f, q, index, field.id, opt.value), "pick")}
                className={on ? styles.chipOn : styles.chipOff}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function RowControl(props: CellProps & { bad: boolean; errId: string }): ReactNode {
  const type = props.field.type;
  if (type === "text") return <RowText {...props} />;
  if (type === "one") return <RowOne {...props} />;
  if (type === "many") return <RowMany {...props} />;
  if (type === "month") return <RowMonth {...props} />;
  return <RowInt {...props} />;
}

function RowCell(props: CellProps) {
  const { q, index, field, ctx } = props;
  const base = `${ctx.uid}-${q.id}-${index}-${field.id}`;
  const errText = ctx.byField[rowErrorKey(q, index, field.id)];
  const wide = (field.options?.length ?? 0) > 3 || field.type === "many";
  return (
    <div role="group" aria-labelledby={`${base}-t`} className={`${ctx.styles.rowField}${wide ? " min-[681px]:col-span-2" : ""}`}>
      <span id={`${base}-t`} className={ctx.styles.rowFieldTitle}>
        {field.say}
      </span>
      <RowControl {...props} bad={!!errText} errId={`${base}-err`} />
      <FieldError id={`${base}-err`} text={errText} className={ctx.styles.err} />
    </div>
  );
}

export function ChecklistRows({ q, ctx }: { q: RowsQuestion; ctx: QuestionCtx }) {
  const { form, busy, styles, edit, resetErrs } = ctx;
  const lines = form.rows?.[q.list] ?? [];
  const lastRow = useRef<HTMLElement | null>(null);
  const justAdded = useRef(false);

  // 더한 줄이 창 아래에 가려지지 않고 즉시 입력할 수 있게 스크롤·초점 이동(NO.1051 6건 이상 줄 추가 확정).
  useEffect(() => {
    if (!justAdded.current) return;
    justAdded.current = false;
    const el = lastRow.current;
    el?.scrollIntoView?.({ block: "nearest" });
    const firstInput = el?.querySelector<HTMLElement>("input:not([disabled]), button[aria-pressed]:not([disabled])");
    firstInput?.focus?.({ preventScroll: true });
  }, [lines.length]);

  const canAdd = lines.length < (q.maxRows ?? Infinity);
  const addText = ["+", q.addLabel].filter(Boolean).join(" ");

  return (
    <>
      {lines.map((line, index) => {
        const label = [q.rowLabel, index + 1].filter(Boolean).join(" ");
        return (
          <section key={index} ref={index === lines.length - 1 ? lastRow : undefined} aria-label={label} className={styles.row}>
            <div className={styles.rowHead}>
              <span>{label}</span>
              <button
                type="button"
                aria-label={`${label} 지우기`}
                disabled={busy}
                onClick={() => {
                  edit([], (f) => removeRow(f, q, index));
                  resetErrs();
                }}
                className={styles.rowDel}
              >
                지우기
              </button>
            </div>
            <div className={styles.rowFields}>
              {q.fields.map((field) => (
                <RowCell key={field.id} q={q} index={index} field={field} line={line} ctx={ctx} />
              ))}
            </div>
          </section>
        );
      })}
      {canAdd && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            justAdded.current = true;
            edit([], (f) => addRow(f, q));
          }}
          className={styles.addBtn}
        >
          {addText}
        </button>
      )}
    </>
  );
}
