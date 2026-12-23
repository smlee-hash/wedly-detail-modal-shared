// 체크리스트 창의 크기별 클래스 묶음(노션 NO.1003).
// normal 은 기업인증 창의 지금 클래스를 그대로 옮겼고, large 는 승인 시안의 .big 값과 @media (max-width:680px) 값이다. Tailwind 4 의 max-[680px] 은 「680px 미만」이라 큰 창은 max-[681px] 로 680px 까지 좁은 모양이 되게 한다.
// 색은 WEDLY 토큰만 쓴다. 글자 층은 토큰(text-wedly-*)이 있는 크기만 토큰으로 쓰고, 토큰이 없는 14px 은 지금 값 그대로 둔다.

export type PanelSize = "normal" | "large";

export type PanelStyles = {
  overlay: string;
  dialog: string;
  head: string;
  /** 창 이름 글 — h2(section 층) 안에 놓인다. 큰 창만 한 층 크게 쓴다. */
  title: string;
  company: string;
  /** 머리 오른쪽 × 단추 — 큰 창은 마우스를 올려도 글자색이 그대로다(승인 시안 .x:hover). */
  closeX: string;
  toolbar: string;
  photoBtn: string;
  sheetBtn: string;
  /** 차림표를 붙이는 단추 감싸개 — 큰 창은 휴대폰 폭에서 윗줄 오른쪽 끝에 붙인다(승인 시안 .big .menu{right:14px}). */
  menuAnchor: string;
  menu: string;
  menuItem: string;
  /** 「PDF · 인쇄」 단추 밑의 설명 글 — 없으면(null) 그리지 않는다. */
  menuNote: string | null;
  body: string;
  /** 머리 칸 격자 — null 이면 칸 수로 정한다(기업인증 지금 모양). 큰 창은 승인 시안 .big .hf(네 칸, 좁으면 두 칸). */
  headGrid: string | null;
  /** 머리 칸 하나(이름 + 입력). */
  headField: string;
  groups: string;
  group: string;
  groupHead: string;
  /** 묶음 제목 글 — h4 안에 놓인다. null 이면 h4 글자 그대로(기업인증). 큰 창은 시안 .big .grp>h4 의 17px. */
  groupTitle: string | null;
  question: string;
  qTitle: string;
  qNo: string;
  qSay: string;
  qBody: string;
  /** 한 칸짜리 답(예·아니오, 숫자)을 질문 글 오른쪽 한 줄에 놓는가 — 큰 창만. */
  inline: boolean;
  /** inline 일 때 질문 글과 답을 한 줄에 묶는 상자, 그 안의 글 쪽·답 쪽. */
  qLine: string;
  qLineTitle: string;
  qAnswer: string;
  /** 앞 질문 답 칸 아래에 이어 그리는 질문(when) 묶음. */
  follow: string;
  /** 이어지는 여러 개 고르기 — 작은 질문 글과 체크 칸을 묶는 상자, 그 글. */
  followMany: string;
  followSay: string;
  /** 이어지는 여러 줄 위에서 언제·무엇을 적는지 알리는 파란 글. */
  followGuide: string;
  err: string;
  chips: string;
  /** 질문 맨 위 단계의 예·아니오 단추 줄 — 큰 창은 단추 최소 폭을 두고 좁은 화면에서 두 칸 격자가 된다. */
  qChips: string;
  chipOn: string;
  chipOff: string;
  manyFlex: string;
  manyGrid: string;
  check: string;
  checkAlone: string;
  checkInline: string;
  checkBox: string;
  /** 체크 칸 이름 글 — 큰 창은 창 뿌리의 줄바꿈(낱말 단위·긴 글은 아무 데서나)을 그대로 물려받는다. */
  checkText: string;
  input: string;
  inputOk: string;
  inputBad: string;
  /** 밑줄 칸(text) 입력 폭 — 시안 .big .in.wide. */
  textWide: string;
  /** 숫자 칸과 「모름」 체크를 한 줄에 묶는 상자 — 시안 .line(큰 창 답 쪽은 줄바꿈 없음, 좁으면 줄바꿈). */
  intLine: string;
  label: string;
  unit: string;
  row: string;
  rowHead: string;
  rowDel: string;
  rowFields: string;
  /** 칸이 셋인 줄 — 시안 .fs.three(좁으면 한 칸). */
  rowFieldsThree: string;
  rowField: string;
  rowFieldTitle: string;
  addBtn: string;
  foot: string;
  msgBox: string;
  btnSecondary: string;
  btnPrimary: string;
};

const FOCUS_BTN = "focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent/30 transition-colors disabled:opacity-60 disabled:cursor-default";
const INPUT_OK = "border-wedly-bd focus:border-wedly-accent focus:ring-wedly-accent/30";
const INPUT_BAD = "border-wedly-red focus:border-wedly-red focus:ring-wedly-red/20";
const CHIP_FOCUS = "transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent/40 disabled:opacity-60";
const CHECK_BOX = "shrink-0 accent-wedly-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent/30";

/** 큰 창 키보드 초점 — 시안 :focus-visible{outline:2px solid rgba(0,106,255,.45);outline-offset:1px}. 단추·칸·체크 네모 자신에 그린다. */
const LARGE_FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-wedly-accent/45";
const LARGE_FOCUS_BTN = `${LARGE_FOCUS} cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-default`;

/** 큰 창 체크칸 한 개 — 시안 .big .ck: 테두리 상자, 켜지면 파란 테두리·옅은 파란 바탕·굵은 글. 저장 중(비활성)이면 흐리게. */
const LARGE_CHECK = [
  "min-h-[44px] min-w-0 gap-2.5 cursor-pointer rounded-[10px] border border-wedly-bd bg-white py-2 pl-3.5 pr-[18px] text-wedly-section leading-[1.45] text-wedly-t1 transition-colors",
  "has-[:checked]:border-wedly-accent has-[:checked]:bg-wedly-bg-blue/40 has-[:checked]:font-semibold",
  "has-[:disabled]:cursor-default has-[:disabled]:opacity-60",
].join(" ");

const NORMAL_BTN = `inline-flex items-center justify-center rounded-lg px-4 py-2 min-h-[40px] sm:min-h-[32px] text-[14px] sm:text-[13px] ${FOCUS_BTN}`;
const LARGE_BTN = `inline-flex items-center justify-center rounded-[10px] px-[18px] py-2 min-h-[40px] text-wedly-section leading-[1.45] ${LARGE_FOCUS_BTN}`;

const NORMAL: PanelStyles = {
  overlay: "fixed inset-0 z-[120] flex items-center justify-center bg-black/45 p-3 sm:p-6",
  dialog:
    "w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden rounded-wedly-card border border-wedly-bd bg-white shadow-wedly-overlay animate-modal-in focus:outline-none",
  head: "px-5 py-3.5 border-b border-wedly-bd/60 bg-white flex items-center justify-between gap-3 shrink-0",
  title: "block",
  company: "text-[12px] text-wedly-muted truncate",
  closeX: "w-8 h-8 inline-flex items-center justify-center rounded-lg text-wedly-t2 hover:text-wedly-t1 hover:bg-wedly-bg-gray transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent shrink-0 text-lg leading-none",
  toolbar: "px-5 py-2.5 border-b border-wedly-bd/40 bg-wedly-bg-gray/40 flex flex-wrap items-center gap-2 shrink-0",
  photoBtn:
    "inline-flex items-center gap-1.5 rounded-lg border border-wedly-bd-blue bg-wedly-bg-blue/40 hover:bg-wedly-bg-blue/70 px-3 py-1.5 min-h-[40px] sm:min-h-[32px] text-[13px] sm:text-[12px] font-semibold text-wedly-accent-ink transition-colors disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent/30",
  sheetBtn: `${NORMAL_BTN} font-medium bg-white text-wedly-t2 border border-wedly-bd hover:bg-wedly-bg-gray inline-flex items-center gap-1.5`,
  menuAnchor: "relative",
  menu: "absolute left-0 top-full mt-1.5 z-20 w-52 rounded-xl border border-wedly-bd bg-white p-1.5 shadow-wedly-overlay",
  menuItem:
    "w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-wedly-t1 hover:bg-wedly-bg-blue/40 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-wedly-accent/30",
  menuNote: "block text-[11px] text-wedly-muted mt-0.5",
  body: "flex-1 overflow-y-auto px-5 py-4 grid gap-4 min-w-0 content-start auto-rows-max",
  headGrid: null,
  headField: "grid gap-1 min-w-0 content-start",
  groups: "grid gap-3 min-w-0",
  group: "rounded-xl border border-wedly-bd overflow-hidden min-w-0",
  groupHead: "px-3.5 py-2 bg-wedly-bg-blue/60 border-b border-wedly-bd flex items-center gap-2 flex-wrap",
  groupTitle: null,
  question: "px-3.5 py-2.5 grid gap-2 min-w-0",
  qTitle: "flex items-start gap-2.5 min-w-0",
  qNo: "w-5 h-5 mt-0.5 rounded-full bg-wedly-navy text-white text-[11px] font-semibold inline-flex items-center justify-center shrink-0",
  qSay: "m-0 text-[14px] sm:text-[13px] font-medium text-wedly-t1 leading-snug break-words min-w-0",
  qBody: "pl-7 min-w-0",
  inline: false,
  qLine: "",
  qLineTitle: "",
  qAnswer: "",
  follow: "grid gap-2 min-w-0 auto-rows-max",
  followMany: "grid gap-2 min-w-0 auto-rows-max",
  followSay: "m-0 text-[14px] sm:text-[13px] font-medium text-wedly-t1 leading-snug",
  followGuide: "m-0 text-[14px] sm:text-[13px] font-medium text-wedly-accent-ink leading-snug",
  err: "mt-1 text-[12px] sm:text-[11px] text-wedly-red-ink",
  chips: "flex flex-wrap gap-1.5",
  qChips: "flex flex-wrap gap-1.5",
  chipOn: `min-h-[40px] sm:min-h-[30px] px-3 rounded-lg border text-[14px] sm:text-[13px] ${CHIP_FOCUS} bg-wedly-accent border-wedly-accent text-white font-medium`,
  chipOff: `min-h-[40px] sm:min-h-[30px] px-3 rounded-lg border text-[14px] sm:text-[13px] ${CHIP_FOCUS} bg-white border-wedly-bd text-wedly-t2 hover:bg-wedly-bg-blue/30`,
  manyFlex: "flex flex-wrap gap-x-4 gap-y-1",
  manyGrid: "grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-0.5",
  check: "flex items-center gap-2 min-h-[40px] sm:min-h-[30px] min-w-0 cursor-pointer text-[14px] sm:text-[13px] text-wedly-t1",
  checkAlone: "flex items-center gap-2 min-h-[40px] sm:min-h-[30px] min-w-0 cursor-pointer text-[14px] sm:text-[13px] text-wedly-t2",
  checkInline: "inline-flex items-center gap-2 min-h-[40px] sm:min-h-[30px] cursor-pointer text-[14px] sm:text-[13px] text-wedly-t2",
  checkBox: `h-4 w-4 ${CHECK_BOX}`,
  checkText: "min-w-0 break-words",
  input:
    "rounded-lg border bg-white text-wedly-t1 px-3 py-1.5 min-h-[40px] sm:min-h-[30px] text-[16px] sm:text-[13px] placeholder:text-wedly-muted hover:border-wedly-accent/50 focus:outline-none focus:ring-2 transition-colors disabled:opacity-60",
  inputOk: INPUT_OK,
  inputBad: INPUT_BAD,
  textWide: "w-full max-w-[420px]",
  intLine: "flex flex-wrap items-center gap-x-3.5 gap-y-1.5",
  label: "text-[13px] sm:text-[12px] font-medium text-wedly-t2",
  unit: "inline-flex items-center gap-1.5 text-[14px] sm:text-[13px] text-wedly-t2",
  row: "rounded-xl border border-wedly-bd overflow-hidden",
  rowHead: "flex justify-between items-center pl-3 pr-2 py-[5px] bg-wedly-bg-gray/55 border-b border-wedly-bd font-bold text-wedly-navy",
  rowDel: `rounded-md px-2 py-1 min-h-[28px] text-[12px] text-wedly-t2 hover:bg-wedly-bg-red hover:text-wedly-red-ink ${FOCUS_BTN}`,
  rowFields: "grid grid-cols-2 max-[680px]:grid-cols-1 gap-x-4 gap-y-[11px] px-3 pt-2.5 pb-3",
  rowFieldsThree: "grid grid-cols-3 max-[680px]:grid-cols-1 gap-x-4 gap-y-[11px] px-3 pt-2.5 pb-3",
  rowField: "grid gap-[5px] content-start min-w-0",
  rowFieldTitle: "text-[12px] font-medium text-wedly-t2",
  addBtn: `${NORMAL_BTN} font-semibold justify-self-start bg-white border border-dashed border-wedly-bd-blue text-wedly-accent-ink hover:bg-wedly-bg-gray`,
  foot: "px-5 py-3 border-t border-wedly-bd/60 bg-wedly-bg-gray/30 flex flex-col gap-2 shrink-0",
  msgBox: "m-0 rounded-lg px-3 py-2 text-[13px] sm:text-[12px] whitespace-pre-line break-words",
  btnSecondary: `${NORMAL_BTN} font-medium bg-white text-wedly-t2 border border-wedly-bd hover:bg-wedly-bg-gray`,
  btnPrimary: `${NORMAL_BTN} font-medium bg-wedly-accent text-white hover:bg-wedly-accent-hover`,
};

const LARGE: PanelStyles = {
  overlay: "fixed inset-0 z-[120] flex items-center justify-center bg-black/45 p-5 max-[681px]:p-2.5",
  dialog:
    "w-full max-w-[900px] max-h-[92dvh] flex flex-col overflow-hidden rounded-wedly-card border border-wedly-bd bg-white shadow-wedly-overlay animate-modal-in focus:outline-none break-keep [overflow-wrap:anywhere] leading-[1.45]",
  head: "px-6 py-4 border-b border-wedly-bd bg-white flex items-center justify-between gap-3 shrink-0",
  title: "block text-wedly-page leading-[1.45]",
  company: "text-wedly-sub leading-[1.45] text-wedly-muted truncate",
  closeX: `w-8 h-8 inline-flex items-center justify-center rounded-lg text-wedly-t2 hover:bg-wedly-bg-gray transition-colors ${LARGE_FOCUS} shrink-0 text-lg leading-[1.45] cursor-pointer disabled:cursor-default`,
  toolbar: "relative px-6 py-3 border-b border-wedly-bd bg-wedly-bg-gray/40 flex flex-wrap items-center gap-2 shrink-0",
  photoBtn:
    `inline-flex items-center justify-center gap-1.5 rounded-[10px] border border-wedly-bd-blue bg-wedly-bg-blue/25 px-[18px] py-2 min-h-[40px] text-wedly-section leading-[1.45] font-semibold text-wedly-accent-ink cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-default ${LARGE_FOCUS}`,
  sheetBtn: `${LARGE_BTN} font-medium bg-white text-wedly-t2 border border-wedly-bd hover:bg-wedly-bg-gray gap-1.5`,
  menuAnchor: "relative max-[681px]:static",
  menu: "absolute left-0 top-full mt-1.5 max-[681px]:left-auto max-[681px]:right-[14px] max-[681px]:top-[58px] max-[681px]:mt-0 z-20 w-[200px] rounded-xl border border-wedly-bd bg-white p-1.5 shadow-wedly-overlay",
  menuItem:
    `w-full flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-wedly-section leading-[1.45] font-semibold text-wedly-navy cursor-pointer hover:bg-wedly-bg-blue/40 transition-colors disabled:cursor-default ${LARGE_FOCUS}`,
  menuNote: null,
  body: "flex-1 overflow-y-auto px-6 py-5 max-[681px]:p-3 grid gap-[18px] min-w-0 content-start auto-rows-max",
  headGrid: "grid gap-3 grid-cols-4 max-[681px]:grid-cols-2 min-w-0",
  headField: "grid gap-1.5 min-w-0 content-start",
  groups: "grid gap-[18px] min-w-0",
  group: "rounded-xl border border-wedly-bd overflow-hidden min-w-0",
  groupHead: "px-5 py-3 bg-wedly-bg-blue/60 border-b border-wedly-bd flex items-center gap-2 flex-wrap",
  groupTitle: "block text-wedly-page leading-[1.45]",
  question: "p-5 max-[681px]:px-3.5 max-[681px]:py-4 grid gap-3.5 min-w-0",
  qTitle: "flex items-start gap-3 min-w-0",
  qNo: "w-[26px] h-[26px] rounded-full bg-wedly-navy text-white text-wedly-section leading-[26px] font-semibold inline-flex items-center justify-center shrink-0",
  qSay: "m-0 text-wedly-page leading-[26px] font-semibold text-wedly-t1 min-w-0",
  qBody: "pl-[38px] max-[681px]:pl-0 min-w-0 grid gap-3.5 auto-rows-max",
  inline: true,
  qLine: "flex flex-wrap items-center justify-between gap-x-6 gap-y-3 min-w-0",
  qLineTitle: "flex-[1_1_320px] max-[681px]:flex-[1_1_100%] min-w-0",
  qAnswer: "flex-none max-[681px]:flex-[1_1_100%] max-[681px]:min-w-0 [&_input[type=text]]:w-[104px] [&>[role=alert]]:mt-1.5",
  follow: "grid gap-3.5 min-w-0 auto-rows-max",
  followMany: "grid gap-2 min-w-0 auto-rows-max",
  followSay: "m-0 text-wedly-section leading-[1.45] font-semibold text-wedly-t1",
  followGuide: "m-0 text-wedly-section leading-[1.45] font-semibold text-wedly-accent-ink",
  err: "text-wedly-sub leading-[1.45] text-wedly-red-ink",
  chips: "flex flex-wrap gap-2",
  qChips: "flex flex-wrap gap-2 max-[681px]:grid max-[681px]:grid-cols-2 [&>button]:min-w-[92px]",
  chipOn: `min-h-[44px] px-5 max-[681px]:px-4 py-2 rounded-[10px] border text-wedly-section leading-[1.45] cursor-pointer transition-colors ${LARGE_FOCUS} disabled:opacity-60 disabled:cursor-default bg-wedly-accent border-wedly-accent text-white font-semibold`,
  chipOff: `min-h-[44px] px-5 max-[681px]:px-4 py-2 rounded-[10px] border text-wedly-section leading-[1.45] cursor-pointer transition-colors ${LARGE_FOCUS} disabled:opacity-60 disabled:cursor-default bg-white border-wedly-bd text-wedly-t1 hover:bg-wedly-bg-blue/40`,
  manyFlex: "flex flex-wrap gap-2",
  // 시안 .big .cks 는 보기 수와 상관없이 줄바꿈 배치다 — 보기 7개인 「나라 돈이면 어느 곳인가요?」도 격자로 바꾸지 않는다.
  manyGrid: "flex flex-wrap gap-2",
  check: `flex items-center ${LARGE_CHECK}`,
  checkAlone: `flex items-center ${LARGE_CHECK}`,
  checkInline: `inline-flex items-center ${LARGE_CHECK}`,
  checkBox: `h-5 w-5 shrink-0 accent-wedly-accent ${LARGE_FOCUS}`,
  checkText: "min-w-0",
  input: `rounded-[10px] border bg-white text-wedly-t1 px-3.5 py-2 min-h-[44px] text-wedly-section leading-[1.45] placeholder:text-wedly-muted hover:border-wedly-bd-blue ${LARGE_FOCUS} transition-colors disabled:bg-wedly-bg-gray/40 disabled:text-wedly-muted`,
  // 시안: 초점이 가도 테두리 색은 그대로(윤곽만), 틀린 칸은 마우스를 올려도 빨간 테두리.
  inputOk: "border-wedly-bd",
  inputBad: "border-wedly-red hover:border-wedly-red",
  textWide: "w-full max-w-[420px]",
  intLine: "flex flex-nowrap max-[681px]:flex-wrap items-center gap-x-3.5 gap-y-1.5",
  label: "text-wedly-section leading-[1.45] font-semibold text-wedly-t1",
  unit: "inline-flex items-center gap-2 text-wedly-section leading-[1.45] text-wedly-t1",
  row: "rounded-xl border border-wedly-bd overflow-hidden",
  rowHead: "flex justify-between items-center pl-[18px] pr-3 py-2.5 bg-wedly-bg-gray/55 border-b border-wedly-bd text-wedly-section leading-[1.45] font-bold text-wedly-navy",
  rowDel: `rounded-md px-3 py-1 min-h-[32px] text-wedly-sub leading-[1.45] text-wedly-t2 hover:bg-wedly-bg-red hover:text-wedly-red-ink ${LARGE_FOCUS_BTN}`,
  rowFields: "grid grid-cols-2 max-[681px]:grid-cols-1 gap-x-6 gap-y-5 p-[18px] max-[681px]:p-3.5",
  rowFieldsThree: "grid grid-cols-3 max-[681px]:grid-cols-1 gap-x-6 gap-y-5 p-[18px] max-[681px]:p-3.5",
  rowField: "grid gap-2 content-start min-w-0",
  rowFieldTitle: "text-wedly-section leading-[1.45] font-semibold text-wedly-t1",
  addBtn: `${LARGE_BTN} font-semibold justify-self-start bg-white border border-dashed border-wedly-bd-blue text-wedly-accent-ink hover:bg-wedly-bg-gray`,
  foot: "px-6 py-3.5 border-t border-wedly-bd bg-wedly-bg-gray/30 flex flex-col gap-2 shrink-0",
  msgBox: "m-0 rounded-lg px-3 py-2 text-wedly-sub leading-[1.45] whitespace-pre-line",
  btnSecondary: `${LARGE_BTN} font-medium bg-white text-wedly-t2 border border-wedly-bd hover:bg-wedly-bg-gray`,
  btnPrimary: `${LARGE_BTN} font-semibold min-w-[120px] bg-wedly-accent text-white hover:bg-wedly-accent-hover`,
};

export function panelStyles(size: PanelSize): PanelStyles {
  return size === "large" ? LARGE : NORMAL;
}
