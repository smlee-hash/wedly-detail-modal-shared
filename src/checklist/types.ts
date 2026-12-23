// 업체 상세창 체크리스트(노션 NO.818·NO.1003) — 질문지 정본(리포트 앱 JSON) 기반 공통 타입.
// 질문·선택지·묶음 글자는 리포트 앱 정본에서 온 spec 으로만 그린다. 종류가 달라도 타입은 이 한 벌을 같이 쓴다.

/** 체크리스트 종류 — cert: 기업인증, policy-fund: 정책자금. */
export type ChecklistKind = "cert" | "policy-fund";

export type ChecklistChoiceValue = "yes" | "no" | "unknown";
/** text 는 정책자금만 — 밑줄 칸에 적는 짧은 글(40자까지). */
export type ChecklistCellKind = "tri" | "factory" | "int" | "months" | "check" | "choice" | "text";
export type ChecklistQuestionType = "one" | "many" | "int" | "months" | "rows" | "text";
/** 기업인증은 yes·no·unknown 과 숫자만, 정책자금은 정본에 적힌 글자 값(예: "past")도 온다. */
export type ChecklistOptionValue = string | number;

export type ChecklistRange = { min: number; max: number; unit: string };

/** 앞 질문의 답 칸(cell)이 그 값(value)일 때만 펼쳐지는 이어지는 질문의 조건. */
export type ChecklistWhen = { cell: string; value: string };

export type ChecklistOption = {
  label: string;
  set: Record<string, ChecklistOptionValue>;
  alone?: boolean;
};

/** 여러 줄 질문(rows) 한 줄 안의 선택지(v2.2: alone 지원). */
export type ChecklistRowFieldOption = {
  label: string;
  value: string;
  alone?: boolean;
};

/** 여러 줄 질문(rows) 한 줄 안의 칸 — v2.2 에서 one·many·month·int(선택지 병행)·text 모두 지원. */
export type ChecklistRowField = {
  id: string;
  say: string;
  type: "one" | "many" | "month" | "int" | "text";
  options?: ChecklistRowFieldOption[];
  after?: string;
  min?: number;
  max?: number;
  maxLength?: number;
  /** text 칸만 — 빈칸에 흐리게 보이는 예 글. */
  hint?: string;
};

export type ChecklistQuestion = {
  id: string;
  no: number;
  say: string;
  bold: string[];
  /** 정책자금만 — say 의 끝부분과 같은 글. 화면은 이 부분만 회색 보통 굵기로 그린다. */
  sayMuted?: string;
  type: ChecklistQuestionType;
  cells: string[];
  options?: ChecklistOption[];
  before?: string;
  after?: string;
  min?: number;
  max?: number;
  years?: ChecklistRange;
  months?: ChecklistRange;
  /** text 질문만 — 빈칸에 흐리게 보이는 예 글. */
  hint?: string;
  /** 정책자금 int 질문만 — 있으면 숫자 칸 옆에 이 글의 체크 칸을 두고, 켜면 값 "unknown" 을 담는다. */
  unknown?: string;
  /**
   * 정책자금만 — 앞 질문의 답이 이 값일 때만 펼쳐진다(여러 줄 질문 또는 여러 개 고르기).
   * 번호(no)는 앞 질문과 같고, 화면은 앞 질문의 답 칸 아래에 이어 그린다.
   */
  when?: ChecklistWhen;
  /** 정책자금 many 질문만 — 한 칸을 켤 때 다른 칸에 적힌 답을 지우지 않는다(다른 체크리스트와 함께 쓰는 칸이라서). */
  keepOthers?: boolean;
  /** 정책자금 many 질문만 — 선택지 없이도 받는 값(예: 다른 체크리스트에서 온 「모름」). 이 질문의 칸에 이 값이 있어도 지우지 않고, 켜진 단추도 없다. */
  alsoAccept?: string[];
  /** 아래 여섯은 rows 질문에만 있다. list = 답의 rows 열쇠, blankRows = 아직 답이 없을 때 미리 펼쳐 두는 빈 줄 수. */
  list?: string;
  rowLabel?: string;
  addLabel?: string;
  maxRows?: number;
  blankRows?: number;
  fields?: ChecklistRowField[];
};

export type ChecklistGroup = {
  id: string;
  /** 정책자금은 빈 글일 수 있다 — 그러면 묶음 제목 줄을 그리지 않는다. */
  title: string;
  /** 기업인증만 있다(누가 답하는 묶음인지 배지). */
  target?: string;
  everyone?: boolean;
  questions: ChecklistQuestion[];
};

export type ChecklistCell = {
  id: string;
  name: string;
  kind: ChecklistCellKind;
};

export type ChecklistHeaderId = "checkedAt" | "staff" | "contactName" | "position" | "phone";

export type ChecklistSpec = {
  /** 없으면 기업인증. */
  kind?: ChecklistKind;
  version: string;
  title: string;
  header: { id: ChecklistHeaderId; label: string }[];
  groups: ChecklistGroup[];
  cells: ChecklistCell[];
};

/** tri·factory·choice 는 선택지 값, check 는 "yes" 또는 null, int 는 정수(정책자금은 "unknown" 도), months 는 총 개월 수, text 는 글자. */
export type ChecklistValue = string | number | null;

/** 여러 줄 한 칸의 값 — text·one·month 는 글자, int 는 정수 또는 특수선택 글자("same"|"unknown"), many 는 글자 배열. */
export type ChecklistRowValue = string | number | string[] | null;

/** 저장되는 한 줄 — 칸 id → 값. 월은 "YYYY" 또는 "YYYY-MM". */
export type ChecklistRow = Record<string, ChecklistRowValue>;

export type ChecklistAnswers = {
  version: string;
  /** 머리 칸 — 기업인증은 다섯, 정책자금은 정본 header 에 있는 넷(확인 날짜 없음). */
  checkedAt?: string | null;
  staff?: string | null;
  contactName?: string | null;
  position?: string | null;
  phone?: string | null;
  values: Record<string, ChecklistValue>;
  /** 여러 줄 질문의 답 — 정책자금만. */
  rows?: Record<string, ChecklistRow[]>;
};

export type ChecklistReportStatus =
  | "pending"
  | "attached"
  | "no-taxbot"
  | "busy"
  | "invalid"
  | "verify-failed"
  | "error";

export type ChecklistSaved = {
  answers: ChecklistAnswers;
  source?: "form" | "file";
  fileName: string | null;
  answeredAt?: string;
  savedAt: string;
  savedBy: string | null;
  savedByApp?: "hive" | "erp" | "auto";
  /** 기업인증만 — 저장하면 리포트를 다시 만든다. */
  report?: { status: ChecklistReportStatus; message?: string; at?: string };
};

/**
 * 다른 체크리스트에서 더 나중에 답한 「함께 쓰는 칸」(지방세·4대보험 체납). 서버가 saved.answers 에는 이미 덮어서 주므로
 * 화면은 저장 기록이 없을 때만 values 를 폼에 넣고, 저장할 때 at 을 baseSharedAt 으로 돌려보낸다.
 * 저장 기록이 있으면 그 기록과 답이 다른 칸만 온다(없으면 답이 있는 칸 모두).
 */
export type ChecklistShared = { values: Record<string, ChecklistValue>; at: string };

/**
 * field: 칸 id, 질문 id, 머리 칸 이름, "values" | "rows" | "version", 여러 줄 질문의 list 이름,
 * 또는 줄 안의 칸 `<list>.<줄 번호(0부터)>.<칸 id>`.
 */
export type ChecklistFieldError = { field: string; message: string };
