// 미팅정보 탭 — 「변경됨」 판정과 저장 대상 고르기 (순수 함수, React 없음).
// 저장된 방문이 없으면 화면이 빈 1차 카드를 자동으로 채워 둔다. 그 카드나 「+ 방문 추가」 뒤
// 손대지 않은 카드는 변경됨도 아니고 저장 대상도 아니다.

export type MeetingLike = { datetime: string; memo?: string; assignee?: string };

function blank(v: string | undefined): boolean {
  return v === undefined || v.trim() === "";
}

/** 방문 일시·메모·담당자가 모두 비었거나 공백뿐이면 빈 카드(undefined 는 빈 값). */
export function isBlankMeeting(m: MeetingLike): boolean {
  return blank(m.datetime) && blank(m.memo) && blank(m.assignee);
}

function sameMeeting(a: MeetingLike, b: MeetingLike): boolean {
  return (a.datetime ?? "") === (b.datetime ?? "")
    && (a.memo ?? "") === (b.memo ?? "")
    && (a.assignee ?? "") === (b.assignee ?? "");
}

/**
 * 한 차수가 마지막 저장 후 바뀌었는지.
 * - 저장본이 없으면 값이 하나라도 든 카드만 변경됨(빈 카드는 아직 손대지 않은 것).
 * - 저장본이 있으면 세 칸을 비교한다(undefined 와 "" 는 같은 값).
 */
export function isMeetingDirty(cur: MeetingLike | undefined, saved: MeetingLike | undefined): boolean {
  if (!saved) return cur ? !isBlankMeeting(cur) : false;
  if (!cur) return true;
  return !sameMeeting(cur, saved);
}

/**
 * 서버에 저장할 방문 목록.
 * skipIdx 번째(삭제할 차수)를 먼저 뺀 뒤, 원래 위치가 savedCount 이상(저장된 적 없는 자리)인
 * 빈 카드를 뺀다. 저장된 적 있는 자리의 카드는 빈 카드라도 그대로 둔다.
 */
export function meetingsToPersist<T extends MeetingLike>(
  meetings: readonly T[],
  savedCount: number,
  skipIdx?: number,
): T[] {
  return meetings.filter((m, i) => {
    if (i === skipIdx) return false;
    if (i >= savedCount && isBlankMeeting(m)) return false;
    return true;
  });
}
