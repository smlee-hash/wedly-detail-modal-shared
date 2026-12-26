// 차수 카드 칸 이름 끝의 부가세 표기를 이름에서 떼어, 괄호째 작은 회색 글씨로 보이게 하는 판정.
// NO.771 요청 3 §3 에서 시작했고, 42a7(12/11 이아영 「진행」)에서 「(VAT 제외)」「(VAT 포함)」「(부가세 포함)」을 모두 같은 방식으로 맞췄다.
// 「부가세 제외·포함」으로 적힌 옛 칸 이름도 화면에서는 「VAT」로 통일해 보인다(42a7 12/23 이아영).
// 화면 표시용일 뿐이라 저장된 칸 이름은 건드리지 않는다. ERP(settlement-mgmt/vat-label.ts)와 같은 규칙이다.
// 끝(뒤 공백 허용)의 표기만 뗀다. 가운데 글자·표시 없는 이름은 그대로다. 떼어 낸 글자는 「(VAT 제외)」처럼 괄호 안 띄어쓰기를 맞춰 돌려준다.

const VAT_TAIL = /\s*\((?:VAT|부가세)\s*(제외|포함)\)\s*$/;

export type VatTag = "(VAT 제외)" | "(VAT 포함)";

export function splitVatLabel(label: string): { name: string; vatTag: VatTag | null } {
  const m = VAT_TAIL.exec(label);
  if (!m) return { name: label, vatTag: null };
  const name = label.replace(VAT_TAIL, "").trimEnd();
  if (!name) return { name: label, vatTag: null }; // 떼면 이름이 비면 그대로 둔다
  return { name, vatTag: m[1] === "제외" ? "(VAT 제외)" : "(VAT 포함)" };
}
