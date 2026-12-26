/**
 * 큰 값 저장 경고 — 수수료율이 100% 를 넘거나 금액이 100억 원 이상이면 저장 전에 한 번 묻는다(노션 42a7, 이아영 12/24).
 *
 * 순수 함수만 둔다. 이번에 바뀐 칸만 본다 — 이미 「그래도 저장」으로 저장한 값을 다른 칸을 고칠 때마다 다시 묻지 않는다.
 * 기준값을 바꾸면 ERP `src/lib/large-value-guard.ts`(자동 입력 경로)도 같이 바꾼다. ERP 시험이 두 기준을 대조한다.
 */
import { overrideKeyOf, type FieldDef, type TierData } from "@wedly/ui-shared";

/** 이 값을 **넘으면** 묻는다. */
export const LARGE_RATE_PERCENT = 100;
/** 이 값 **이상이면** 묻는다. */
export const LARGE_AMOUNT_WON = 10_000_000_000;

export type LargeValueKind = "rate" | "amount";
export type LargeValueItem = { tierId: string; tierIndex: number; key: string; label: string; kind: LargeValueKind; value: number };

function numberOf(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.replace(/[,\s%원]/g, "");
  if (text === "") return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

/** 이 칸의 이 값이 큰 값인가. 글자·날짜·고르기 칸은 보지 않는다. */
export function largeValueKind(field: Pick<FieldDef, "type" | "formulaResult">, value: unknown): LargeValueKind | null {
  const shape = field.type === "formula" ? (field.formulaResult ?? "number") : field.type;
  if (shape !== "percent" && shape !== "number") return null;
  const n = numberOf(value);
  if (n === null) return null;
  if (shape === "percent") return n > LARGE_RATE_PERCENT ? "rate" : null;
  return n >= LARGE_AMOUNT_WON ? "amount" : null;
}

/** 「300%」·「12,000,000,000원」 */
export function largeValueText(kind: LargeValueKind, value: number): string {
  return `${value.toLocaleString("ko-KR", { maximumFractionDigits: 6 })}${kind === "rate" ? "%" : "원"}`;
}

/** 저장된 차수(saved)와 저장하려는 차수(next)를 id 로 맞춰, 새로 큰 값이 된 칸을 찾는다. */
export function newLargeValues(saved: TierData[], next: TierData[], fields: FieldDef[]): LargeValueItem[] {
  const before = new Map(saved.map((t) => [t.id, t]));
  return next.flatMap((tier, tierIndex) => fields.flatMap((field) => {
    // 수식 칸의 계산값은 저장하지 않는다. 사람이 직접 고친 값(_ovr_)만 저장된다.
    const key = field.type === "formula" ? overrideKeyOf(field.key) : field.key;
    const kind = largeValueKind(field, tier[key]);
    if (!kind) return [];
    const value = numberOf(tier[key])!;
    if (numberOf(before.get(tier.id)?.[key]) === value) return [];
    return [{ tierId: tier.id, tierIndex, key, label: field.label, kind, value }];
  }));
}

/**
 * 경고 창이 떠 있는 동안 서버에서 새 차수가 들어왔을 때, 이번에 바꾼 칸(base → next)만 새 차수(current) 위에 얹는다.
 * 창을 열 때의 묶음을 통째로 보내면 그사이 남이 고친 칸을 옛 값으로 덮는다.
 */
export function rebaseTierEdit(base: TierData[], next: TierData[], current: TierData[]): TierData[] {
  const before = new Map(base.map((t) => [t.id, t]));
  const after = new Map(next.map((t) => [t.id, t]));
  const currentIds = new Set(current.map((t) => t.id));
  const merged = current.map((tier) => {
    const b = before.get(tier.id);
    const n = after.get(tier.id);
    if (!b || !n) return tier;
    const out: TierData = { ...tier };
    for (const key of new Set([...Object.keys(b), ...Object.keys(n)])) {
      if (Object.is(b[key], n[key])) continue;
      if (key in n) out[key] = n[key];
      else delete out[key];
    }
    return out;
  });
  return [...merged, ...next.filter((t) => !before.has(t.id) && !currentIds.has(t.id))];
}
