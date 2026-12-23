"use client";

// 질문 하나의 답 칸(노션 NO.818·NO.1003) — one·many·int·months·text 와 여러 줄(rows).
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
  toggleIntUnknown,
  toggleMany,
  toggleMonthsOption,
} from "./form-state";
import { FREE_TEXT_MAX, isRowsQuestion } from "./rows";

/** muted 는 say 의 끝부분과 같을 때만 회색으로 그린다 — 읽히는 글은 say 그대로다. */
function QuestionSay({ say, bold, muted }: { say: string; bold: readonly string[]; muted?: string }) {
  const tail = muted && say.endsWith(muted) ? muted : "";
  const segs = splitBoldSegments(tail ? say.slice(0, -tail.length) : say, bold);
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
      {tail && <span className="text-wedly-section font-medium text-wedly-muted">{tail}</span>}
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
            <span className={styles.checkText}>{opt.label}</span>
          </label>
        );
      })}
    </div>
  );
}

/** 숫자 칸 — 정책자금 질문에 구간 선택지(options)나 unknown 체크 칸이 있으면 함께 그리고, 선택하면 숫자 칸을 비운다. */
function IntBody({ q, ctx, keys, errId, bad }: { q: ChecklistQuestion; ctx: QuestionCtx; keys: readonly string[]; errId: string; bad: boolean }) {
  const { form, busy, styles, digitsOnly, edit } = ctx;
  const cellId = q.cells[0];
  const opts = q.options ?? [];
  const unknown = !!q.unknown && form.values[cellId] === "unknown";
  const hasUnknownOpt = opts.some((o) => Object.values(o.set).includes("unknown"));
  const showUnknownCheck = !!q.unknown && !hasUnknownOpt;
  const number = (
    <span className={styles.unit}>
      {q.before && <span>{q.before}</span>}
      <IntInput
        styles={styles}
        digitsOnly={digitsOnly}
        value={unknown ? "" : (form.intText[cellId] ?? "")}
        max={q.max}
        disabled={busy || (showUnknownCheck && unknown)}
        bad={bad}
        errId={errId}
        ariaLabel={digitsOnly ? q.say : undefined}
        onText={(v) => edit(keys, (f) => setIntText(f, cellId, v))}
      />
      {q.after && <span>{q.after}</span>}
    </span>
  );
  if (opts.length === 0 && !showUnknownCheck) return number;
  if (opts.length === 0) {
    return (
      <div className={styles.intLine}>
        {number}
        <label className={styles.checkInline}>
          <input type="checkbox" checked={unknown} disabled={busy} onChange={() => edit(keys, (f) => toggleIntUnknown(f, q), "pick")} className={styles.checkBox} />
          <span>{q.unknown}</span>
        </label>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      {number}
      <div className={styles.chips}>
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
      {showUnknownCheck && (
        <label className={styles.checkInline}>
          <input type="checkbox" checked={unknown} disabled={busy} onChange={() => edit(keys, (f) => toggleIntUnknown(f, q), "pick")} className={styles.checkBox} />
          <span>{q.unknown}</span>
        </label>
      )}
    </div>
  );
}

/** 밑줄 칸 하나(정책자금 2판) — 40자까지, 빈칸에는 예 글을 흐리게 보인다. */
function TextBody({ q, ctx, keys, errId, bad }: { q: ChecklistQuestion; ctx: QuestionCtx; keys: readonly string[]; errId: string; bad: boolean }) {
  const { form, busy, styles, edit } = ctx;
  const cellId = q.cells[0];
  const value = form.values[cellId];
  return (
    <input
      type="text"
      autoComplete="off"
      maxLength={FREE_TEXT_MAX}
      value={typeof value === "string" ? value : ""}
      placeholder={q.hint}
      aria-label={q.say}
      disabled={busy}
      aria-invalid={bad}
      aria-describedby={bad ? errId : undefined}
      onChange={(e) => {
        const v = e.target.value;
        edit(keys, (f) => setTextValue(f, cellId, v));
      }}
      className={`${styles.input} ${bad ? styles.inputBad : styles.inputOk} ${styles.textWide}`}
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
  if (q.type === "months") return <MonthsBody q={q} ctx={ctx} keys={keys} errId={errId} bad={bad} />;
  if (q.type === "text") return <TextBody q={q} ctx={ctx} keys={keys} errId={errId} bad={bad} />;
  if (isRowsQuestion(q)) return <ChecklistRows q={q} ctx={ctx} />;
  return null;
}

/** 「있음」이면 … — 앞 질문의 어떤 답일 때 적는 줄인지 그 선택지 글로 알린다. 맞는 선택지가 없으면 질문 글만. */
function guideText(q: ChecklistQuestion, parent: ChecklistQuestion): string {
  const when = q.when;
  const answer = when && parent.options?.find((o) => o.set[when.cell] === when.value);
  return answer ? `「${answer.label}」이면 ${q.say}` : q.say;
}

/**
 * 이어지는 질문(when) — 번호 없이 답 칸 위에 그 질문의 글을 보이고, 접근성 이름도 그 글이다.
 * 여러 줄은 앞 질문의 답까지 붙인 파란 안내 글, 그 밖은 작은 질문 글이다.
 */
function FollowUp({ q, parent, ctx }: { q: ChecklistQuestion; parent: ChecklistQuestion; ctx: QuestionCtx }) {
  const { styles } = ctx;
  const errId = `${ctx.uid}-${q.id}-err`;
  const sayId = `${ctx.uid}-${q.id}-say`;
  const errText = questionError(q, ctx.byField);
  const rows = isRowsQuestion(q);
  return (
    <div role="group" aria-labelledby={sayId} className={rows ? styles.follow : styles.followMany}>
      <p id={sayId} className={rows ? styles.followGuide : styles.followSay}>
        {rows ? guideText(q, parent) : q.say}
      </p>
      <QuestionAnswer q={q} ctx={ctx} errId={errId} bad={!!errText} />
      <FieldError id={errId} text={errText} className={styles.err} />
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
  // 한 칸짜리 답(예·아니오, 단순 숫자)은 큰 창에서 질문 글 오른쪽 한 줄에 놓는다. 구간 칩이 붙은 숫자 질문(v2.2 신용점수)은 아래 줄에 펼친다.
  const inline = styles.inline && (q.type === "one" || (q.type === "int" && !(q.options && q.options.length > 0))) && q.cells.length === 1;
  const title = (
    <div className={inline ? `${styles.qTitle} ${styles.qLineTitle}` : styles.qTitle}>
      <span className={styles.qNo}>{q.no}</span>
      <p id={sayId} className={styles.qSay}>
        <QuestionSay say={q.say} bold={q.bold ?? []} muted={q.sayMuted} />
      </p>
    </div>
  );
  const answer = <QuestionAnswer q={q} ctx={ctx} errId={errId} bad={!!errText} />;
  const error = <FieldError id={errId} text={errText} className={styles.err} />;
  const follows = followUps.map((w) => <FollowUp key={w.id} q={w} parent={q} ctx={ctx} />);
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
