// 미팅정보 탭 — 「변경됨」 판정과 저장 대상 고르기 (순수 함수).
// 손대지 않은 빈 카드는 변경됨도 아니고 저장 대상도 아니어야 한다.
import { describe, expect, it } from "vitest";
import { isBlankMeeting, isMeetingDirty, meetingsToPersist } from "../meetings-dirty";

const BLANK = { datetime: "", memo: "", assignee: "" };

describe("isBlankMeeting", () => {
  it("세 칸이 모두 비면 빈 카드다", () => {
    expect(isBlankMeeting(BLANK)).toBe(true);
  });
  it("메모·담당자가 없는(undefined) 카드도 빈 카드다", () => {
    expect(isBlankMeeting({ datetime: "" })).toBe(true);
  });
  it("공백뿐인 칸은 빈 값으로 본다", () => {
    expect(isBlankMeeting({ datetime: "  ", memo: " \n ", assignee: "\t" })).toBe(true);
  });
  it("한 칸이라도 값이 있으면 빈 카드가 아니다", () => {
    expect(isBlankMeeting({ datetime: "2026-12-22T10:00" })).toBe(false);
    expect(isBlankMeeting({ datetime: "", memo: "방문 안건" })).toBe(false);
    expect(isBlankMeeting({ datetime: "", memo: "", assignee: "김팀장" })).toBe(false);
  });
});

describe("isMeetingDirty", () => {
  it("저장본이 없는 빈 카드는 변경됨이 아니다(열자마자 자동으로 채운 1차 카드)", () => {
    expect(isMeetingDirty(BLANK, undefined)).toBe(false);
    expect(isMeetingDirty({ datetime: "" }, undefined)).toBe(false);
  });
  it("저장본이 없고 카드도 없으면 변경됨이 아니다", () => {
    expect(isMeetingDirty(undefined, undefined)).toBe(false);
  });
  it("저장본이 없는 새 카드에 값을 넣으면 변경됨이다", () => {
    expect(isMeetingDirty({ datetime: "2026-12-22T10:00", memo: "", assignee: "" }, undefined)).toBe(true);
    expect(isMeetingDirty({ datetime: "", memo: "안건", assignee: "" }, undefined)).toBe(true);
    expect(isMeetingDirty({ datetime: "", memo: "", assignee: "김팀장" }, undefined)).toBe(true);
  });
  it("저장본과 같으면 변경됨이 아니다", () => {
    const m = { datetime: "2026-12-22T10:00", memo: "안건", assignee: "김팀장" };
    expect(isMeetingDirty({ ...m }, { ...m })).toBe(false);
  });
  it("저장된 카드를 고치면 변경됨이다", () => {
    const saved = { datetime: "2026-12-22T10:00", memo: "안건", assignee: "김팀장" };
    expect(isMeetingDirty({ ...saved, memo: "안건 수정" }, saved)).toBe(true);
    expect(isMeetingDirty({ ...saved, datetime: "2026-12-23T10:00" }, saved)).toBe(true);
    expect(isMeetingDirty({ ...saved, assignee: "" }, saved)).toBe(true);
  });
  it("저장본에 메모·담당자가 없던 방문은 undefined 와 빈 문자열을 같은 값으로 본다", () => {
    const saved = { datetime: "2026-12-22T10:00" };
    expect(isMeetingDirty({ datetime: "2026-12-22T10:00", memo: "", assignee: "" }, saved)).toBe(false);
    expect(isMeetingDirty({ datetime: "2026-12-22T10:00", memo: "안건", assignee: "" }, saved)).toBe(true);
  });
  it("저장된 방문을 모두 비우면 변경됨이다(저장본이 있으니 비운 것도 바뀐 것)", () => {
    expect(isMeetingDirty(BLANK, { datetime: "2026-12-22T10:00" })).toBe(true);
  });
  it("저장본은 있는데 카드가 없어졌으면 변경됨이다", () => {
    expect(isMeetingDirty(undefined, { datetime: "2026-12-22T10:00" })).toBe(true);
  });
});

describe("meetingsToPersist", () => {
  const A = { datetime: "2026-12-22T10:00", memo: "", assignee: "" };
  const B = { datetime: "2026-12-23T10:00", memo: "", assignee: "" };

  it("저장된 적 없는 자리의 빈 카드는 뺀다(저장 0건 · 자동 채운 1차 카드)", () => {
    expect(meetingsToPersist([BLANK], 0)).toEqual([]);
  });
  it("값을 넣은 새 카드는 저장 대상이다", () => {
    expect(meetingsToPersist([A], 0)).toEqual([A]);
  });
  it("앞 카드를 고쳐 저장할 때 손대지 않은 뒤 빈 카드는 뺀다", () => {
    expect(meetingsToPersist([A, BLANK], 1)).toEqual([A]);
  });
  it("저장된 적 있는 자리의 카드는 빈 카드라도 그대로 둔다(저장된 방문을 비운 경우)", () => {
    expect(meetingsToPersist([BLANK, B], 2)).toEqual([BLANK, B]);
  });
  it("저장된 자리 사이에 낀 새 빈 카드가 없으면 순서를 바꾸지 않는다", () => {
    expect(meetingsToPersist([A, B, BLANK], 2)).toEqual([A, B]);
  });
  it("새 칸의 값이 있는 카드와 빈 카드가 섞이면 빈 카드만 빠진다", () => {
    expect(meetingsToPersist([A, BLANK, B], 1)).toEqual([A, B]);
  });
  it("skipIdx 번째는 먼저 뺀다(삭제)", () => {
    expect(meetingsToPersist([A, B], 2, 0)).toEqual([B]);
    expect(meetingsToPersist([A, B], 2, 1)).toEqual([A]);
  });
  it("삭제 때도 저장된 적 없는 빈 카드는 같이 빠진다", () => {
    expect(meetingsToPersist([A, B, BLANK], 2, 0)).toEqual([B]);
  });
  it("원래 위치 기준이라 skipIdx 앞뒤로 저장 여부 판단이 어긋나지 않는다", () => {
    // 저장된 2개(A, 빈카드) + 새 빈 카드. 0번을 지워도 1번(저장된 빈 카드)은 남고 2번(새 빈 카드)만 빠진다.
    expect(meetingsToPersist([A, BLANK, BLANK], 2, 0)).toEqual([BLANK]);
  });
  it("원본 배열을 바꾸지 않는다", () => {
    const src = [A, BLANK];
    meetingsToPersist(src, 1);
    expect(src).toEqual([A, BLANK]);
  });
});
