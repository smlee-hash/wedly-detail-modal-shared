import { parseTiers, type FieldDef, type TierData } from "@wedly/ui-shared";

/**
 * 차수 목록 읽기 — **「빈 목록」과 「아직 없음」을 가른다.**
 *
 * 공용 `parseTiers` 는 빈 배열을 받으면 빈 차수 1개를 새로 만들어 준다(처음 쓰는 회사용).
 * 그런데 그 때문에 **마지막 차수를 지우면 곧바로 빈 차수가 되살아났다** — 지운 자리에 빈
 * 「1차」 카드가 다시 뜨고, 저장값은 이미 `[]` 라 서버 쓰기조차 건너뛰어 **아무리 지워도
 * 되살아났다**(독립 리뷰 F4, 삭제 확인창 문구와도 정반대).
 * 그래서 **값이 분명히 빈 배열일 때만** 빈 목록 그대로 둔다. 값이 아예 없는(null·미설정)
 * 회사는 지금처럼 빈 차수 1개로 시작한다 — 기존 동작 그대로다.
 */
export function parseTiersKeepEmpty(raw: unknown, fields: FieldDef[]): TierData[] {
  let arr: unknown = raw;
  if (typeof raw === "string") {
    const t = raw.trim();
    if (t === "") return parseTiers(raw, fields);
    try { arr = JSON.parse(t); } catch { return parseTiers(raw, fields); }
  }
  if (Array.isArray(arr) && arr.length === 0) return [];
  return parseTiers(raw, fields);
}
