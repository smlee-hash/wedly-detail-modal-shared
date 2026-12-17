// 기업인증 체크리스트(노션 NO.818) — 상세창 탭을 오가도 적던 값을 잃지 않게 하는 임시 보관(React 없음, 시험 대상).
// 다른 탭(히스토리·파일)을 누르면 체크리스트 부품이 사라졌다가 돌아오면 새로 그려진다 — 그때 적던 값을 되살리려고 여기에 잠깐 둔다.
// ★ 고객 자료라서 브라우저 메모리(이 모듈 안의 Map)에만 둔다. localStorage·sessionStorage·서버에는 쓰지 않는다 — 새로 고침·창 닫기에는 사라진다.
// 값을 로그에 남기지 않는다.
import type { ChecklistSaved } from "./types";
import type { ChecklistForm } from "./form-state";

/** 초안 수명 — 마지막으로 저장한 때부터 30분. */
export const DRAFT_TTL_MS = 30 * 60 * 1000;
/** 한꺼번에 둘 수 있는 초안 수 — 넘치면 가장 오래된 것부터 지운다. */
export const DRAFT_MAX = 10;

export type ChecklistDraft = {
  /** 적을 때의 양식 판(spec.version) — 판이 바뀌었으면 칸 모양이 달라 되살리지 않는다. */
  specVersion: string;
  form: ChecklistForm;
  /** 적을 때 부품이 알던 저장 기록(없으면 null) — 서버 기록과 견주어 그 사이 다른 사람이 저장했는지 가린다. */
  saved: ChecklistSaved | null;
  /** 적을 때 부품이 알던 공유 시각(공유 값이 없으면 필드 없음) — 그 사이 공유 값이 바뀌었는지 가린다. */
  sharedAt?: string;
  /** 엑셀로 채운 경우의 파일 이름. */
  fileName: string | null;
};

type Entry = { draft: ChecklistDraft; at: number };

const store = new Map<string, Entry>();

/** 폼·저장 기록은 JSON 으로 표현되는 값뿐이라 JSON 복사로 충분하다 — 보관본과 화면 상태가 같은 객체를 공유하지 않게 한다. */
function cloneDraft(d: ChecklistDraft): ChecklistDraft {
  return JSON.parse(JSON.stringify(d)) as ChecklistDraft;
}

function usableKey(key: string): boolean {
  return key.trim() !== "";
}

function isExpired(at: number, nowMs: number): boolean {
  return nowMs - at >= DRAFT_TTL_MS;
}

/** 초안을 보관한다. 같은 key 는 덮어쓰고(수명은 그때부터 다시), 빈 key 는 무시한다. 10개를 넘으면 가장 오래된 것부터 지운다. */
export function saveDraft(key: string, draft: ChecklistDraft, nowMs: number = Date.now()): void {
  if (!usableKey(key)) return;
  for (const [k, e] of store) if (isExpired(e.at, nowMs)) store.delete(k);
  store.delete(key);
  store.set(key, { draft: cloneDraft(draft), at: nowMs });
  while (store.size > DRAFT_MAX) {
    let oldestKey: string | null = null;
    let oldestAt = Infinity;
    for (const [k, e] of store) {
      if (e.at < oldestAt) {
        oldestAt = e.at;
        oldestKey = k;
      }
    }
    if (oldestKey === null) break;
    store.delete(oldestKey);
  }
}

/**
 * 유효한 초안을 복사해 돌려준다(지우지는 않는다 — 탭을 여러 번 오가도 되살아나게).
 * 없거나 30분이 지났거나 양식 판 이름이 다르면 null 이고, 지난 것·다른 판은 보관본도 지운다. 빈 key 는 null.
 */
export function readDraft(key: string, specVersion: string, nowMs: number = Date.now()): ChecklistDraft | null {
  if (!usableKey(key)) return null;
  const e = store.get(key);
  if (!e) return null;
  if (isExpired(e.at, nowMs) || e.draft.specVersion !== specVersion) {
    store.delete(key);
    return null;
  }
  return cloneDraft(e.draft);
}

/** 초안을 지운다(저장 성공·「저장된 답 불러오기」·되돌리기). 없거나 빈 key 면 아무 일도 없다. */
export function dropDraft(key: string): void {
  if (!usableKey(key)) return;
  store.delete(key);
}

/** 보관한 초안을 모두 지운다. */
export function clearAllDrafts(): void {
  store.clear();
}

export type RestoreDecision =
  /** 되살릴 초안이 없다 — 서버 기록으로 처음부터 그린다. */
  | { kind: "none" }
  /** 초안을 적은 뒤 서버 저장 기록이 그대로다 — 칸은 초안, 저장 기록은 서버(최신 리포트 상태) 것. */
  | { kind: "same"; draft: ChecklistDraft; saved: ChecklistSaved | null }
  /**
   * 그 사이 다른 사람이 저장했다 — 칸은 초안, 저장 기록은 초안의 옛 것(덮어쓰기가 409 로 막히게),
   * 서버의 새 기록은 serverSaved(「저장된 답 불러오기」에 쓴다).
   */
  | { kind: "conflict"; draft: ChecklistDraft; saved: ChecklistSaved | null; serverSaved: ChecklistSaved | null };

/** 처음 불러오기가 성공했을 때 초안을 어떻게 되살릴지 정한다 — 저장 시각(savedAt)과 공유 시각(sharedAt)이 둘 다 같은지만 본다(둘 다 기록 없음도 같음). */
export function restoreDecision(
  draft: ChecklistDraft | null,
  serverSaved: ChecklistSaved | null,
  serverSharedAt: string | null = null,
): RestoreDecision {
  if (!draft) return { kind: "none" };
  const sameSaved = (draft.saved?.savedAt ?? null) === (serverSaved?.savedAt ?? null);
  const sameShared = (draft.sharedAt ?? null) === serverSharedAt;
  if (sameSaved && sameShared) return { kind: "same", draft, saved: serverSaved };
  return { kind: "conflict", draft, saved: draft.saved, serverSaved };
}
