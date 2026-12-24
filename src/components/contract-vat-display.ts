// NO.625 — 정부지원금 계약정보 차수 카드의 「계약금(부가세 포함)」(계약금 × 1.1) 표시 전용 도우미.
// ─────────────────────────────────────────────────────────────────────────────
// 계약금(공급가·부가세 제외)은 저장값이지만 「계약금(부가세 포함)」은 화면에서만 계산해
// 계약금 바로 뒤에 읽기 전용으로 보여 주며, 차수 JSON·칸 정의·합계 저장에는 절대 넣지 않는다.
import type { FieldDef } from "@wedly/ui-shared";

/** 정부지원금 계약 차수 카드의 계약금(공급가) 키. */
export const CONTRACT_AMOUNT_TIER_KEY = "계약금";

/** 화면 표시 전용 키 — 밑줄로 시작해 실제 칸 정의·저장값과 겹치지 않는다. */
export const CONTRACT_VAT_TIER_KEY = "_계약금VAT포함";

/** 화면 표시 이름. 「VAT」 표기로 통일한다(42a7 12/23 이아영). */
export const CONTRACT_VAT_TIER_LABEL = "계약금(VAT 포함)";

/** 마우스 안내 문구. */
export const CONTRACT_VAT_TIER_DESC = "계약금(공급가) × 1.1 자동 표시 (저장되지 않음)";

const PLAIN_NUMBER = /^[+-]?\d+(\.\d+)?$/;

export const CONTRACT_VAT_TIER_FIELD: FieldDef = {
  key: CONTRACT_VAT_TIER_KEY,
  label: CONTRACT_VAT_TIER_LABEL,
  type: "number",
};

/**
 * 계약금(공급가)을 부가세 포함 금액(× 1.1, 원 단위 반올림)으로 계산한다.
 * 숫자·숫자 모양 문자열(「1,000,000원」)만 읽고, 비었거나 숫자가 아니면 null. 음수(환불)는 음수로 둔다.
 */
export function contractAmountIncludingVat(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? Math.round(value * 1.1) : null;
  }
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[,\s]/g, "").replace(/원$/, "");
  if (!PLAIN_NUMBER.test(cleaned)) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? Math.round(parsed * 1.1) : null;
}

/** 사람이 이미 저장해 둔 「계약금 포함」 칸의 이름(옛 「부가세」·새 「VAT」 둘 다, 띄어쓰기 무시). */
const STORED_VAT_INCLUDED_LABELS: ReadonlySet<string> = new Set(["계약금(부가세포함)", "계약금(VAT포함)"]);

function hasVatIncludedField(fields: readonly FieldDef[]): boolean {
  return fields.some(
    (f) => f.key === CONTRACT_VAT_TIER_KEY || STORED_VAT_INCLUDED_LABELS.has(f.label.replace(/\s+/g, "")),
  );
}

/**
 * 화면에 그릴 차수 카드 목록(visible)에 「계약금(VAT 포함)」 표시 칸을 계약금 바로 뒤에 끼워 넣는다.
 * - 원본 칸 정의(fields)·rowLayout 저장값은 건드리지 않는다.
 * - 계약금이 속한 줄만 조정해 다른 줄의 칸 묶음은 밀리지 않게 유지한다.
 */
export function withContractVatDisplayLayout(
  visible: { fields: FieldDef[]; rowLayout: number[] },
  enabled: boolean,
  stackSingleColumn: boolean,
): { fields: FieldDef[]; rowLayout: number[] } {
  if (!enabled) return visible;
  if (hasVatIncludedField(visible.fields)) return visible;
  if (!visible.fields.some((f) => f.key === CONTRACT_AMOUNT_TIER_KEY)) return visible;

  const outFields: FieldDef[] = [];
  const outLayout: number[] = [];
  let cursor = 0;

  const pushRow = (row: FieldDef[], cols: number) => {
    const pos = row.findIndex((f) => f.key === CONTRACT_AMOUNT_TIER_KEY);
    if (pos < 0) {
      outFields.push(...row);
      outLayout.push(cols);
      return;
    }
    const expanded = [...row.slice(0, pos + 1), CONTRACT_VAT_TIER_FIELD, ...row.slice(pos + 1)];
    if (stackSingleColumn && cols === 1 && row.length === 1) {
      outFields.push(...expanded);
      outLayout.push(1, 1);
      return;
    }
    if (expanded.length <= 3) {
      outFields.push(...expanded);
      outLayout.push(Math.max(cols, expanded.length));
      return;
    }
    // 원래 3칸 줄(expanded 4칸)은 계약금과 부가세 포함 칸이 같은 줄에 나란히 남도록 2줄로 나눈다.
    outFields.push(...expanded);
    if (pos === 1) {
      outLayout.push(3, 1);
    } else {
      outLayout.push(2, 2);
    }
  };

  for (const rawCols of visible.rowLayout) {
    if (cursor >= visible.fields.length) break;
    const cols = rawCols === 3 ? 3 : rawCols === 2 ? 2 : 1;
    const row = visible.fields.slice(cursor, cursor + cols);
    cursor += row.length;
    pushRow(row, cols);
  }
  while (cursor < visible.fields.length) {
    pushRow([visible.fields[cursor]], 1);
    cursor += 1;
  }

  return { fields: outFields, rowLayout: outLayout };
}
