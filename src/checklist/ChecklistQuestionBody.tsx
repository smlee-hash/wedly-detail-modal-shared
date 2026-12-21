"use client";

// 질문 하나의 답 칸(노션 NO.818·NO.1003) — one·many·int·months 와 여러 줄(rows).
// 질문·선택지 글은 모두 spec 에서 온다. 크기별 클래스는 panel-styles 에서 받는다.
// 이어지는 질문(when)은 자기 번호·질문 글 없이, 조건이 맞을 때 앞 질문 블록의 답 칸 아래에 이어 그린다.
import { useId, type ReactNode } from "react";
import type { ChecklistQuestion } from "./types";
import { ChecklistRows, FieldError, IntInput, type QuestionCtx } from "./ChecklistRows";
import { afterAnswer } from "./follow";
import {
  isOptionSelected,
  pickIntOption,
  pickOne,
  questionError,
  setIntText,
  setMonthsText,
  setTextValue,
  splitBoldSegments,
  toggleMany,
  toggleMonthsOption,
} from "./form-state";
import { isRowsQuestion } from "./rows";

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

function OptionChips({ q, ctx, keys }: { q: ChecklistQuestion; ctx: QuestionCtx; keys: readonly string[] }) {
  const { form, busy, styles, edit } = ctx;
  return (
    <div className={styles.qChips}>
      {(q.options ?? []).map((opt) => {
        const on = isOptionSelected(opt, form);
        return (
          <button
            key={opt.label}
            type="button"
            aria-pressed={on}
            disabled={busy}
            onClick={() => edit(keys, (f) => afterAnswer(ctx.spec, pickOne(f, q, opt), q), "pick")}
            className={on ? styles.chipOn : styles.chipOff}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function ManyChecks({ q, ctx, keys }: { q: ChecklistQuestion; ctx: QuestionCtx; keys: readonly string[] }) {
  const { form, busy, styles, edit } = ctx;
  const options = q.options ?? [];
  return (
    <div className={options.length > 5 ? styles.manyGrid : styles.manyFlex}>
      {options.map((opt) => {
        const on = isOptionSelected(opt, form);
        return (
          <label key={opt.label} className={opt.alone ? styles.checkAlone : styles.check}>
            <input
              type="checkbox"
              checked={on}
              disabled={busy}
              onChange={() => edit(keys, (f) => afterAnswer(ctx.spec, toggleMany(f, q, opt), q), "pick")}
              className={styles.checkBox}
            />
            <span className="min-w-0 break-words">{opt.label}</span>
          </label>
        );
      })}
    </div>
  );
}

function IntBody({ q, ctx, keys, errId, bad }: { q: ChecklistQuestion; ctx: QuestionCtx; keys: readonly string[]; errId: string; bad: boolean }) {
  const { form, busy, styles, digitsOnly, edit } = ctx;
  const cellId = q.cells[0];
  const opts = q.options ?? [];
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <span className={styles.unit}>
        {q.before && <span>{q.before}</span>}
        <IntInput
          styles={styles}
          digitsOnly={digitsOnly}
          value={form.intText[cellId] ?? ""}
          max={q.max}
          disabled={busy}
          bad={bad}
          errId={errId}
          onText={(v) => edit(keys, (f) => setIntText(f, cellId, v))}
        />
        {q.after && <span>{q.after}</span>}
      </span>
      {opts.length > 0 && (
        <div className={styles.qChips}>
          {opts.map((opt) => {
            const on = isOptionSelected(opt, form);
            return (
              <button
                key={opt.label}
                type="button"
                aria-pressed={on}
                disabled={busy}
                onClick={() => edit(keys, (f) => pickIntOption(f, q, opt), "pick")}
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

function TextBody({ q, ctx, keys, errId, bad }: { q: ChecklistQuestion; ctx: QuestionCtx; keys: readonly string[]; errId: string; bad: boolean }) {
  const { form, busy, styles, edit } = ctx;
  const cellId = q.cells[0];
  const val = typeof form.values[cellId] === "string" ? (form.values[cellId] as string) : "";
  return (
    <input
      type="text"
      autoComplete="off"
      maxLength={40}
      placeholder={q.hint ?? ""}
      value={val}
      disabled={busy}
      aria-invalid={bad}
      aria-describedby={bad ? errId : undefined}
      onChange={(e) => edit(keys, (f) => setTextValue(f, cellId, e.target.value))}
      className={`${styles.input} ${bad ? styles.inputBad : styles.inputOk} w-full max-w-[360px]`}
    />
  );
}

function MonthsBody({ q, ctx, keys, errId, bad }: { q: ChecklistQuestion; ctx: QuestionCtx; keys: readonly string[]; errId: string; bad: boolean }) {
  const { form, busy, styles, edit } = ctx;
  const cellId = q.cells[0];
  const yr = q.years ?? { min: 0, max: 10, unit: "년" };
  const mr = q.months ?? { min: 0, max: 11, unit: "개월" };
  const inputClass = `${styles.input} ${bad ? styles.inputBad : styles.inputOk} w-[64px] text-right`;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <span className={styles.unit}>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={3}
          value={form.ymText[cellId]?.years ?? ""}
          disabled={busy}
          aria-label={yr.unit}
          aria-invalid={bad}
          aria-describedby={bad ? errId : undefined}
          onChange={(e) => {
            const v = e.target.value;
            edit(keys, (f) => setMonthsText(f, cellId, "years", v));
          }}
          className={inputClass}
        />
        <span>{yr.unit}</span>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={3}
          value={form.ymText[cellId]?.months ?? ""}
          disabled={busy}
          aria-label={mr.unit}
          aria-invalid={bad}
          aria-describedby={bad ? errId : undefined}
          onChange={(e) => {
            const v = e.target.value;
            edit(keys, (f) => setMonthsText(f, cellId, "months", v));
          }}
          className={inputClass}
        />
        <span>{mr.unit}</span>
      </span>
      {(q.options ?? []).map((opt) => {
        const on = isOptionSelected(opt, form);
        return (
          <label key={opt.label} className={styles.checkInline}>
            <input
              type="checkbox"
              checked={on}
              disabled={busy}
              onChange={() => edit(keys, (f) => toggleMonthsOption(f, cellId, opt))}
              className={styles.checkBox}
            />
            <span>{opt.label}</span>
          </label>
        );
      })}
    </div>
  );
}

function QuestionAnswer({ q, ctx, errId, bad }: { q: ChecklistQuestion; ctx: QuestionCtx; errId: string; bad: boolean }): ReactNode {
  const keys = [q.id, ...q.cells];
  if (q.type === "one" && q.options) return <OptionChips q={q} ctx={ctx} keys={keys} />;
  if (q.type === "many" && q.options) return <ManyChecks q={q} ctx={ctx} keys={keys} />;
  if (q.type === "int") return <IntBody q={q} ctx={ctx} keys={keys} errId={errId} bad={bad} />;
  if (q.type === "text") return <TextBody q={q} ctx={ctx} keys={keys} errId={errId} bad={bad} />;
  if (q.type === "months") return <MonthsBody q={q} ctx={ctx} keys={keys} errId={errId} bad={bad} />;
  if (isRowsQuestion(q)) return <ChecklistRows q={q} ctx={ctx} />;
  return null;
}

/**
 * 이어지는 질문(when) — 번호 없이 답 칸과 오류만. 접근성 이름은 늘 그 질문의 글이다.
 * 여러 개 고르기는 작은 질문 글을 체크 칸 위에 보이고, 여러 줄은 카드가 스스로 설명하므로 글을 보이지 않는다.
 */
function FollowUp({ q, ctx }: { q: ChecklistQuestion; ctx: QuestionCtx }) {
  const { styles } = ctx;
  const errId = `${ctx.uid}-${q.id}-err`;
  const sayId = `${ctx.uid}-${q.id}-say`;
  const errText = questionError(q, ctx.byField);
  const body = (
    <>
      <QuestionAnswer q={q} ctx={ctx} errId={errId} bad={!!errText} />
      <FieldError id={errId} text={errText} className={styles.err} />
    </>
  );
  if (q.type !== "many") {
    return (
      <div role="group" aria-label={q.say} className={styles.follow}>
        {body}
      </div>
    );
  }
  return (
    <div role="group" aria-labelledby={sayId} className={styles.followMany}>
      <p id={sayId} className={styles.followSay}>
        {q.say}
      </p>
      {body}
    </div>
  );
}

/**
 * 질문 한 칸 — 번호·질문 글·답 칸·오류. 질문마다 묶음(role="group")이고 이름은 질문 글이다.
 * followUps 는 이 질문의 답에 따라 펼쳐진 이어지는 질문들(조건이 맞는 것만 부르는 쪽이 골라 준다)이다.
 */
export function ChecklistQuestionBlock({ q, ctx, followUps = [] }: { q: ChecklistQuestion; ctx: QuestionCtx; followUps?: readonly ChecklistQuestion[] }) {
  const baseId = useId();
  const sayId = `${baseId}-say`;
  const errId = `${ctx.uid}-${q.id}-err`;
  const errText = questionError(q, ctx.byField);
  const { styles } = ctx;
  // 한 칸짜리 답(예·아니오, 단순 숫자)은 큰 창에서 질문 글 오른쪽 한 줄에 놓는다. 구간 칩이 붙은 숫자(신용점수)는 넉넉하게 아래 줄에 놓는다.
  const inline = styles.inline && ((q.type === "one" && q.cells.length === 1) || (q.type === "int" && q.cells.length === 1 && !(q.options && q.options.length > 0)));
  const title = (
    <div className={inline ? `${styles.qTitle} ${styles.qLineTitle}` : styles.qTitle}>
      <span className={styles.qNo}>{q.no}</span>
      <p id={sayId} className={styles.qSay}>
        <QuestionSay say={q.say} bold={q.bold ?? []} />
      </p>
    </div>
  );
  const answer = <QuestionAnswer q={q} ctx={ctx} errId={errId} bad={!!errText} />;
  const error = <FieldError id={errId} text={errText} className={styles.err} />;
  const follows = followUps.map((w) => <FollowUp key={w.id} q={w} ctx={ctx} />);
  if (!inline) {
    return (
      <div role="group" aria-labelledby={sayId} className={styles.question}>
        {title}
        <div className={styles.qBody}>
          {answer}
          {error}
          {follows}
        </div>
      </div>
    );
  }
  return (
    <div role="group" aria-labelledby={sayId} className={styles.question}>
      <div className={styles.qLine}>
        {title}
        <div className={styles.qAnswer}>
          {answer}
          {error}
        </div>
      </div>
      {follows.length > 0 && <div className={styles.qBody}>{follows}</div>}
    </div>
  );
}
