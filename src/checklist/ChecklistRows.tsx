"use client";

// 여러 줄 질문(rows, 정책자금)의 줄 카드와 「+ 줄 추가」(노션 NO.1003).
// 숫자 칸·오류 글 같은 작은 부품도 여기서 낸다 — ChecklistQuestionBody 와 서로 가져오는 고리를 만들지 않으려는 것이다.
import { useEffect, useRef, type ReactNode } from "react";
import type { ChecklistRowField, ChecklistSpec } from "./types";
import type { PanelStyles } from "./panel-styles";
import type { ChecklistForm } from "./form-state";
import {
  FREE_TEXT_MAX,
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
  /** 숫자 칸이 숫자 아닌 글자를 바로 지우고 자릿수를 질문의 max 로 정하는가 — 정책자금 승인 시안. */
  digitsOnly: boolean;
  byField: Record<string, string>;
  uid: string;
  edit: EditFn;
  /** 줄을 지우면 줄 번호가 밀려 오류 표시를 모두 지운다. */
  resetErrs: () => void;
};

const DEFAULT_DIGITS = 3;
/** max 가 없는 정책자금 숫자 칸의 최대 자릿수. */
const MAX_DIGITS = 8;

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
  /** 칸 이름이 따로 보이지 않을 때(질문 글 옆 숫자 칸) 읽어 줄 이름. */
  ariaLabel?: string;
  onText: (text: string) => void;
};

/**
 * 숫자 칸 하나 — 기업인증은 지금 그대로(3자리·76px·글자 거르지 않음), 정책자금은 승인 시안 2판대로 숫자 아닌 글자를 바로 지우고
 * max 의 자릿수까지(신용점수 1000 → 4자리)·폭 104px.
 * 정책자금 칸에는 maxLength 를 주지 않는다 — 브라우저가 「1,000」을 먼저 잘라 다른 숫자가 된다. 글자를 지운 뒤 자릿수를 넘으면 앞 값을 둔다.
 */
export function IntInput({ styles, digitsOnly, value, max, disabled, bad, errId, ariaLabel, onText }: IntInputProps) {
  const width = digitsOnly ? "w-[104px]" : "w-[76px]";
  const maxDigits = max !== undefined && max > 0 ? String(max).length : MAX_DIGITS;
  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={digitsOnly ? undefined : DEFAULT_DIGITS}
      value={value}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-invalid={bad}
      aria-describedby={bad ? errId : undefined}
      onChange={(e) => {
        const next = digitsOnly ? onlyDigits(e.target.value) : e.target.value;
        if (digitsOnly && (next === value || (next.length > maxDigits && next.length >= value.length))) return;
        onText(next);
      }}
      className={`${styles.input} ${bad ? styles.inputBad : styles.inputOk} ${width} text-right`}
    />
  );
}

type CellProps = { q: RowsQuestion; index: number; field: ChecklistRowField; line: FormRow; ctx: QuestionCtx };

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
  const selected = new Set(splitManyValues(line[field.id] ?? ""));
  return (
    <div className={styles.chips}>
      {(field.options ?? []).map((opt) => {
        const on = selected.has(opt.value);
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

/** 년·월 칸 — 정책자금 승인 시안은 큰 창의 숫자 칸 최소 폭(76px)이 년·월에도 걸려 둘 다 76px 이다. */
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

/** 밑줄 칸(정책자금 2판) — 40자까지, 빈칸에는 예 글을 흐리게 보인다. */
function RowText({ q, index, field, line, ctx, bad, errId }: CellProps & { bad: boolean; errId: string }) {
  const { busy, styles, edit } = ctx;
  const keys = [rowErrorKey(q, index, field.id), q.list];
  const label = [q.rowLabel, index + 1].filter(Boolean).join(" ");
  return (
    <input
      type="text"
      autoComplete="off"
      maxLength={field.maxLength ?? FREE_TEXT_MAX}
      value={line[field.id] ?? ""}
      placeholder={field.hint}
      aria-label={`${label} ${field.say}`}
      disabled={busy}
      aria-invalid={bad}
      aria-describedby={bad ? errId : undefined}
      onChange={(e) => {
        const v = e.target.value;
        edit(keys, (f) => setRowText(f, q, index, field.id, v));
      }}
      className={`${styles.input} ${bad ? styles.inputBad : styles.inputOk} w-full min-w-0`}
    />
  );
}

function RowInt({ q, index, field, line, ctx, bad, errId }: CellProps & { bad: boolean; errId: string }) {
  const { busy, styles, digitsOnly, edit } = ctx;
  const keys = [rowErrorKey(q, index, field.id), q.list];
  const opts = field.options ?? [];
  const raw = line[field.id] ?? "";
  const matchedOpt = opts.find((o) => o.value === raw);
  const inputVal = matchedOpt ? "" : raw;
  const number = (
    <span className={styles.unit}>
      <IntInput
        styles={styles}
        digitsOnly={digitsOnly}
        value={inputVal}
        max={field.max}
        disabled={busy}
        bad={bad}
        errId={errId}
        onText={(v) => edit(keys, (f) => setRowText(f, q, index, field.id, v))}
      />
      {field.after && <span>{field.after}</span>}
    </span>
  );
  if (opts.length === 0) return number;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {number}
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
    </div>
  );
}

function RowControl(props: CellProps & { bad: boolean; errId: string }): ReactNode {
  const type = props.field.type;
  if (type === "one") return <RowOne {...props} />;
  if (type === "many") return <RowMany {...props} />;
  if (type === "month") return <RowMonth {...props} />;
  if (type === "text") return <RowText {...props} />;
  return <RowInt {...props} />;
}

function RowCell(props: CellProps) {
  const { q, index, field, ctx } = props;
  const base = `${ctx.uid}-${q.id}-${index}-${field.id}`;
  const errText = ctx.byField[rowErrorKey(q, index, field.id)];
  const wide = (field.options?.length ?? 0) > 3;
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

  // 더한 줄이 창 아래에 가려지지 않게 스크롤하고 첫 입력 칸에 바로 초점을 맞춘다(NO.1051 6건 초과 즉시 입력).
  useEffect(() => {
    if (!justAdded.current) return;
    justAdded.current = false;
    const el = lastRow.current;
    if (!el) return;
    el.scrollIntoView?.({ block: "nearest" });
    const firstField = el.querySelector<HTMLElement>("div[role='group'] input, div[role='group'] button");
    firstField?.focus?.();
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
            <div className={q.fields.length === 3 ? styles.rowFieldsThree : styles.rowFields}>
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
