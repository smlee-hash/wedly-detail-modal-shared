"use client";

// 여러 줄 질문(rows, 정책자금)의 줄 카드와 「+ 줄 추가」(노션 NO.1003).
// 숫자 칸·오류 글 같은 작은 부품도 여기서 낸다 — ChecklistQuestionBody 와 서로 가져오는 고리를 만들지 않으려는 것이다.
import { useEffect, useRef, type ReactNode } from "react";
import type { ChecklistRowField, ChecklistSpec } from "./types";
import type { PanelStyles } from "./panel-styles";
import type { ChecklistForm } from "./form-state";
import {
  addRow,
  cleanCountText,
  joinMonth,
  pickRowOption,
  removeRow,
  rowErrorKey,
  setRowText,
  splitMonth,
  type FormRow,
  type RowsQuestion,
} from "./rows";

export type EditFn = (keys: readonly string[], fn: (f: ChecklistForm) => ChecklistForm) => void;

/** 질문 칸들이 함께 받는 값 — 화면 상태는 부르는 쪽(훅)이 갖는다. */
export type QuestionCtx = {
  /** 질문지 — 「예」를 누르면 이어지는 줄 질문에 빈 줄을 여는 데 쓴다. */
  spec: ChecklistSpec;
  form: ChecklistForm;
  /** 저장·읽기 중이면 모든 입력과 줄 단추를 잠근다. */
  busy: boolean;
  styles: PanelStyles;
  /** 숫자 칸이 쉼표·빈칸을 빼 주고 자릿수·폭을 질문의 max 로 정하는가. */
  digitsOnly: boolean;
  byField: Record<string, string>;
  uid: string;
  edit: EditFn;
  /** 줄을 지우면 줄 번호가 밀려 오류 표시를 모두 지운다. */
  resetErrs: () => void;
};

const DEFAULT_DIGITS = 3;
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

/**
 * 숫자 칸 하나 — 기업인증은 지금 그대로(3자리·76px·글자 거르지 않음), 정책자금은 max 자릿수·폭 76/104px·쉼표와 빈칸만 뺀다.
 * 정책자금 칸에는 maxLength 를 주지 않는다 — 브라우저가 「1,000,000」을 먼저 잘라 다른 숫자가 된다. 자릿수를 넘으면 앞 값을 둔다.
 * 숫자 아닌 글자가 섞인 글은 그대로 보여 주고 저장 때 빨간 글로 알린다(cleanCountText).
 */
export function IntInput({ styles, digitsOnly, value, max, disabled, bad, errId, onText }: IntInputProps) {
  const digits = digitsOnly && max !== undefined ? String(max).length : null;
  const width = digitsOnly && max !== undefined && max > WIDE_MAX ? "w-[104px]" : "w-[76px]";
  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={digits === null ? DEFAULT_DIGITS : undefined}
      value={value}
      disabled={disabled}
      aria-invalid={bad}
      aria-describedby={bad ? errId : undefined}
      onChange={(e) => {
        const next = digitsOnly ? cleanCountText(e.target.value) : e.target.value;
        const tooLong = digits !== null && next.length > digits && onlyDigits(next) === next;
        if (!tooLong) onText(next);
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
            onClick={() => edit(keys, (f) => pickRowOption(f, q, index, field.id, opt.value))}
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
  const { busy, styles, edit } = ctx;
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
        className={`${cls} w-[64px]`}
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
        className={`${cls} w-[48px]`}
      />
      <span>월</span>
    </span>
  );
}

function RowInt({ q, index, field, line, ctx, bad, errId }: CellProps & { bad: boolean; errId: string }) {
  const { busy, styles, digitsOnly, edit } = ctx;
  const keys = [rowErrorKey(q, index, field.id), q.list];
  return (
    <span className={styles.unit}>
      <IntInput
        styles={styles}
        digitsOnly={digitsOnly}
        value={line[field.id] ?? ""}
        max={field.max}
        disabled={busy}
        bad={bad}
        errId={errId}
        onText={(v) => edit(keys, (f) => setRowText(f, q, index, field.id, v))}
      />
      {field.after && <span>{field.after}</span>}
    </span>
  );
}

function RowControl(props: CellProps & { bad: boolean; errId: string }): ReactNode {
  const type = props.field.type;
  if (type === "one") return <RowOne {...props} />;
  if (type === "month") return <RowMonth {...props} />;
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

  // 더한 줄이 창 아래에 가려지지 않게 — jsdom 에는 scrollIntoView 가 없다.
  useEffect(() => {
    if (!justAdded.current) return;
    justAdded.current = false;
    lastRow.current?.scrollIntoView?.({ block: "nearest" });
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
