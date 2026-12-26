"use client";

// 정부지원금 상세 섹션 공용 패널 (3앱 공통 — ERP·하이브·일루아).
// ─────────────────────────────────────────────────────────────────────────────
// ERP 전용이던 GovSubsidyPolicyPanel 을 detail-modal-shared 로 옮기고 "설정 주입식"으로 일반화.
// 각 앱 어댑터가 createGovSubsidyPanel(config) 로 자기 설정(편집권한·경로)을 넣어
// components.sectionPanels["government-subsidy"] 에 주입한다.
//
// 구조(경정청구 상세와 동일): 도메인 탭 아래 하위 탭 5개.
//   · 히스토리 : 공용 HistoryPanel + 앱별 댓글 경로(config.commentsPath). 보기전용(config.commentsReadOnly)이면 작성 차단.
//     config.filterHistoryRows 를 넣은 앱만 히스토리 소유 항목을 계약(정책) 행과 따로 고른다 — 값·수수료·미팅 저장은 항상 filterPolicyRows 쪽.
//   · 계약/정산/환불 : 공용 SettlementInfoTab — 칸 목록·합계카드를 "공용 저장소"에서 읽어 3앱 동일 렌더.
//   · 미팅 : adapter.components.MeetingsTab (앱별 주입).
//
// 편집 게이트: config.editable(값 수정) · config.allowStructureEdit(칸/카드 구조 편집, ERP만).
//   하이브 = 보기 전용(둘 다 off). 일루아 = 값 수정 가능·구조는 ERP에서만.
//
// 주의: SettlementInfoTab 은 dms 의 두 갈래 핀(ERP/하이브·일루아)에서 일부 prop(enableConditionalFormula)이
//   달라, 본 패널은 같은 코드가 두 갈래에서 모두 빌드되도록 ComponentType<any> 로 느슨히 받는다
//   (기존 어댑터 components 캐스팅 관행과 동일). 미지원 prop 은 런타임에서 해당 컴포넌트가 무시한다.

import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import {
  HistoryPanel,
  timeAgo,
  type HistoryAdapter,
  type UnifiedComment,
  type SectionPanelProps,
  type ScoreCardDef,
  COMMON_BASIC_FIELD_SPECS,
  useDetailLoadState,
  checkApiResult,
  makePersistError,
  failureReason,
} from "@wedly/ui-shared";
import SettlementInfoTabBase from "./SettlementInfoTab";
import { GOV_SUB_TABS, resolveGovSubTab, type GovSubTab } from "./gov-subtab";
import { resolveHistoryGate } from "./gov-history-gate";
import {
  CONTRACT_LOAD_FAILED_TITLE, CONTRACT_LOCK_BODY, CONTRACT_LOCK_DROPPED_NOTICE, HISTORY_LOCK_BODY,
  ContractLockedError, resolveContractLock,
} from "./gov-contract-lock";
import { buildGovEvalBase } from "./gov-eval-context";
import {
  mergeTiersAcrossRows,
  splitMergedTiers,
  parseMergedTierId,
  parseTierArray,
  tierListChanged,
} from "./gov-merged-tiers";

// dms 두 갈래 핀의 prop 차이를 흡수(느슨한 타입). 런타임은 각 갈래 컴포넌트가 자기 prop 만 사용.
const SettlementInfoTab = SettlementInfoTabBase as unknown as ComponentType<Record<string, unknown>>;

// 합계 카드 4종 — ERP 정책자금과 동일(3앱 공용 상수).
const DEFAULT_SCORE_CARDS: ScoreCardDef[] = [
  { id: "policy",  label: "정책자금 총액",         color: "gray",   formula: { plus: ["정책자금총액"],   minus: [] } },
  { id: "success", label: "성공보수 총액",         color: "blue",   formula: { plus: ["성공보수총액"],   minus: [] } },
  { id: "fee",     label: "컨설턴트 수수료 총액",   color: "yellow", formula: { plus: ["컨설턴트수수료"], minus: [] } },
  { id: "revenue", label: "매출",                 color: "green",  formula: { plus: ["성공보수총액"],   minus: ["컨설턴트수수료"] } },
];

// 정책 도메인 비율 계산 키(ERP 정책자금과 동일).
const RATIO = { baseKey: "07계약금", feeKey: "13컨설턴트수수료", baseLabel: "계약금", feeLabel: "컨설턴트 수수료" };

export type GovSubsidyPanelConfig = {
  /** 값(계약금 등) 수정 가능 여부. ERP·일루아 true, 하이브 false. */
  editable: boolean;
  /** 칸/카드 정의(구조) 편집 허용. ERP만 true(정의는 한 곳에서). 일루아·하이브 false. */
  allowStructureEdit: boolean;
  /** 관리자가 아니어도 값(계약정보·정산 등) 수정·신규 추가 허용(옵트인). 미설정 시 기존대로 관리자만.
   *  구조/칸 정의 편집은 이 플래그와 무관하게 항상 실제 관리자만(allowStructureEdit && isAdmin). */
  allowNonAdminEdit?: boolean;
  /** 수수료 계산식에 '반올림·내림' 항을 더할 수 있게 할지. 기본 꺼짐 — ERP 만 켠다.
   *  (사장님 결정 2026-08-15: 수수료 계산식은 ERP 에서만 관리) */
  allowStepTerms?: boolean;
  /** 히스토리 출처 라벨: "erp" | "hive" | "illua". */
  ownSource: string;
  /** ERP만 조건부 수식 UI. */
  enableConditionalFormula?: boolean;
  /** 조건부 수식 옵션(현재 행 기준). ERP만 제공. */
  conditionFieldOptions?: (row: Record<string, unknown>) => unknown;
  /** 히스토리 댓글 경로. */
  commentsPath: (entryId: string) => string;
  /**
   * 차수 카드 제목 옆에 그릴 것(선택). 이 패널은 계약·정산·환불 차수 카드를 직접 그리므로,
   * 공용 SettlementInfoTab 의 renderTierBadge 를 여기서 한 번 더 이어 준다.
   * 미주입이면 지금과 100% 동일 — 다른 앱에는 영향이 없다.
   */
  renderTierBadge?: (ctx: {
    entryId: string;
    kind: "contract" | "settlement" | "refund";
    index: number;
    tierId: string;
    /** 이 차수 고유 id 가 형제 차수와 겹치는가(겹치면 받는 쪽이 표시를 감춘다) */
    tierIdDuplicated?: boolean;
  }) => ReactNode;
  /** 하위 탭(계약·정산·환불) 머리에 앱이 끼우는 부품 — ERP 만 주입(수식 설정 버튼). 미주입이면 아무것도 그리지 않는다. */
  renderSubTabHeader?: (ctx: { subTab: "contract" | "settlement" | "refund"; entryId: string }) => ReactNode;
  /** 보기 전용(하이브): 작성/수정/삭제 차단. */
  commentsReadOnly?: boolean;
  /** 이미지 붙여넣기 업로드 경로(기본 /api/upload). */
  uploadPath?: string;
  /** 칸/카드 설정 읽기 경로 — 모두 공용 policy-fund-* 저장소를 가리킨다(3앱 동일). */
  contractFieldsPath: string;
  refundFieldsPath: string;
  settlementFieldsPath: string;
  configPath: string;
  /** 값 저장(editable일 때만). */
  savePolicyField?: (entryId: string, key: string, value: string | number | boolean | null) => Promise<void>;
  /** 새 계약 생성(editable일 때만). 없으면 자동 생성 불가. */
  createContract?: (primaryRow: Record<string, unknown>) => Promise<string>;
  /** 이 그룹 행 중 정책 행만 골라내기(도메인 키 차이 흡수). */
  filterPolicyRows: (rows: SectionPanelProps["rows"]) => SectionPanelProps["rows"];
  /**
   * 히스토리를 가진 항목 고르기(선택). 계약 행이 아닌 항목(예: 무료 행)에만 기록이 있는 회사를 위해
   * 히스토리 소유 항목을 계약 행과 따로 정한다. 미주입이면 지금처럼 고른 계약 하나의 히스토리 — 100% 동일.
   * 주입하면 돌려준 항목 모두의 댓글을 합쳐 보여 주고, 첫 항목이 히스토리 대표(식별·게이트·pageId·새 글 대상)다.
   * 수정·삭제는 그 글을 가진 원래 항목으로만 가며, 주인을 못 찾거나 둘 이상이면 쓰지 않고 실패한다.
   * 값·수수료·미팅 저장은 이 값과 무관하게 filterPolicyRows 쪽 항목에만 쓴다.
   */
  filterHistoryRows?: (rows: SectionPanelProps["rows"]) => SectionPanelProps["rows"];
  /** 조건부 수식 기준 칸을 가져올 기본정보 도메인(ERP가 "government-subsidy" 등 주입). */
  conditionBasicDomain?: string;
};

type SubTab = GovSubTab;
const SUB_TABS = GOV_SUB_TABS;

async function commentsJson(res: Response): Promise<UnifiedComment[]> {
  // 앱별 댓글 응답 형태 차이 흡수: ERP={data:[...]}, 일루아={data:{illuaComments:[...]}},
  // 하이브 읽기전용={data:[...]}, 그 외 {data:{comments:[...]}} / {data:{hiveComments:[...]}}.
  const j = await res.json().catch(() => null);
  // ★실패를 "빈 목록 성공"으로 바꾸지 않는다(2026-08-26 배포본 브라우저 확인에서 발견).
  //  로그인이 풀린 상태(401)에서 등록을 누르면 여기가 빈 배열을 돌려줘, 화면 목록이 통째로
  //  비워지고 입력칸까지 지워져 **방금 쓴 글이 흔적 없이 사라졌다.** 실제로 재현했다.
  //  오류를 던지면 위 부품이 친 글을 그대로 남기고 왜 실패했는지 안내한다.
  const bad = checkApiResult(res, j);
  if (bad !== "none") throw makePersistError(bad, failureReason(bad));
  const d = (j as { data?: unknown } | null)?.data as
    | UnifiedComment[]
    | { comments?: UnifiedComment[]; illuaComments?: UnifiedComment[]; hiveComments?: UnifiedComment[] }
    | null
    | undefined;
  if (Array.isArray(d)) return d;
  if (d && Array.isArray(d.comments)) return d.comments;
  if (d && Array.isArray(d.illuaComments)) return d.illuaComments;
  if (d && Array.isArray(d.hiveComments)) return d.hiveComments;
  return [];
}

/** 댓글 고유 id — 그 글의 소유 항목을 찾는 열쇠. 읽을 수 없으면 빈 문자열(= 주인 불명). */
function commentIdOf(c: UnifiedComment): string {
  const id = c.id as unknown;
  return typeof id === "string" || typeof id === "number" ? String(id) : "";
}

/** 히스토리 소유 항목 id — 빈 값 제외·중복 제거·순서 유지. 첫 번째가 히스토리 대표. */
function uniqueEntryIds(rows: SectionPanelProps["rows"]): string[] {
  const out: string[] = [];
  for (const r of rows) {
    const id = r?.entryId;
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

/** 앱별 설정을 받아 정부지원금 섹션 패널 컴포넌트를 만든다(sectionPanels 에 주입). */
export function createGovSubsidyPanel(config: GovSubsidyPanelConfig) {
  function GovSubsidyPanel({
    rows,
    primaryRow,
    isAdmin,
    onSaved,
    adapter,
    historyOnly,
    hiddenSubTabs,
    hideSubTabBar,
    subTab: subTabProp,
    onSubTabChange,
  }: SectionPanelProps & {
    /** true 면 히스토리만 그린다(넓은 2분할 오른쪽 레일용). 미전달이면 기존 전체 패널 그대로. */
    historyOnly?: boolean;
    /** 숨길 하위 탭 키(예: 히스토리를 오른쪽으로 옮길 때 ["history"]). 미전달이면 불변. */
    hiddenSubTabs?: string[];
    /** true 면 이 패널의 하위 탭 줄을 그리지 않는다 — 바깥(오른쪽 한 줄)으로 끌어올렸을 때. 미전달 불변. */
    hideSubTabBar?: boolean;
    /** 바깥이 하위 탭을 지정할 때. 제어 여부는 onSubTabChange 가 함수일 때만 — 이 값만 오면 무시(기존 앱 불변). */
    subTab?: string;
    /** 함수로 오면 클릭을 바깥에 알린다. hideSubTabBar 와 함께면 제어 모드. 미전달이면 내부 상태만. */
    onSubTabChange?: (t: string) => void;
  }) {
    const policyRows = config.filterPolicyRows(rows);
    const TIER_KEYS = ["계약정보_차수", "정산정보", "환불정보_차수"] as const;
    // ★policyRows 는 렌더마다 새 배열이라 그대로 의존성에 쓰면 아래 합치기 계산이 매 렌더 새로 돈다.
    //   그래서 「줄 id + 차수 원문」만 뽑은 글자를 기준으로 삼는다(ERP 판 독립 리뷰 F7 과 같은 이유).
    const policyKey = policyRows
      .map((r) => `${r.entryId}:${TIER_KEYS.map((k) => JSON.stringify((r.row ?? {})[k] ?? null)).join("|")}`)
      .join("\u0001");
    const policyOwnerIds = useMemo(() => policyRows.map((r) => r.entryId), [policyKey]); // eslint-disable-line react-hooks/exhaustive-deps
    // 항목이 없어도 히스토리로 먼저 연다 — 첫 메모 입력칸(또는 안내)이 바로 보이게(재작업 2026-07-15).
    // 기존엔 항목 없으면 '계약정보'로 열려, 첫 메모 입력이 가능한지 알기 어려웠다.
    const [subTab, setSubTab] = useState<SubTab>("history");
    // 제어 모드 = 콜백이 있고 + 바깥이 탭 줄을 그린다(hideSubTabBar). 판정 근거는 resolveGovSubTab 주석.
    const isSubTabControlled = typeof onSubTabChange === "function" && hideSubTabBar === true;
    // ★ 폴백은 prop 을 넘긴 쪽에서만 — 미전달이면 그대로(기존 앱 렌더 불변).
    const displaySubTabs = hiddenSubTabs?.length
      ? SUB_TABS.filter((t) => !hiddenSubTabs.includes(t.key))
      : SUB_TABS;
    const shownSubTab: SubTab = resolveGovSubTab({
      subTabProp,
      internal: subTab,
      controlled: isSubTabControlled,
      hiddenSubTabs,
      historyOnly,
    });
    const [err, setErr] = useState<string | null>(null);
    const [userName, setUserName] = useState("");
    const createdIdRef = useRef<string>("");
    const createPromiseRef = useRef<Promise<string> | null>(null);
    // 합친 차수 저장은 한 번에 하나씩 차례로 보낸다 — 늦게 도착한 앞 저장이 뒤 저장(되돌림 등)을 덮지 않게(saveMergedTiers).
    const tierSaveChainRef = useRef<Promise<void>>(Promise.resolve());
    // 마지막 저장이 실패한 「칸 묶음|계약 줄」. 화면에는 저장 안 된 값이 남아 있어, 안 바뀐 것처럼 보여도 성공할 때까지 다시 보낸다.
    const failedTierSavesRef = useRef(new Set<string>());

    useEffect(() => {
      adapter.api.currentUser().then((u) => setUserName(u?.name ?? "")).catch(() => {});
    }, [adapter]);

    // 회사 행의 _id 가 있으면 그것만으로 회사를 구분한다. 새 업체를 등록하는 중에 연락처·사업자번호(조회 기준)가
    // 바뀌어도 만드는 중이거나 방금 만든 계약 줄 기억을 지우지 않아, 다음 저장이 계약을 한 번 더 만들지 않는다(10/15 계약 2 중복 생성).
    // _id 가 아직 없는 행만 예전처럼 사업자번호로 구분한다.
    const companyId = primaryRow["_id"];
    const hasCompanyId = companyId !== undefined && companyId !== null && companyId !== "";
    const anchorKey = hasCompanyId
      ? String(companyId)
      : String(primaryRow["15사업자번호"] ?? primaryRow["04사업자번호"] ?? "");
    useEffect(() => {
      createdIdRef.current = "";
      createPromiseRef.current = null;
    }, [anchorKey]);

    // 계약 알약(「계약 1·2 / + 추가」)을 없애 「보고 있는 계약 고르기」가 사라졌다. entryId·data 는 항상
    // 대표 줄(첫 줄)을 가리키며, 첫 저장 때 줄 만들기·미팅정보 저장처럼 **한 줄을 골라야 하는 일**의 기준으로 쓴다.
    // 계약·정산·환불 차수는 아래 mergedTiers 가 그 회사의 모든 계약 줄에서 모아 한 목록으로 보여 준다.
    const entry = policyRows[0] ?? null;
    const entryId = entry?.entryId ?? "";
    const data = (entry?.row ?? {}) as Record<string, unknown>;

    // 히스토리 소유 항목 — filterHistoryRows 를 넣은 앱만 계약(정책) 행과 따로 정한다.
    // 안 넣은 앱은 계약 줄이 하나면 예전과 똑같고(null), 여럿이면 모든 계약 줄의 기록을 합친다 — 계약을 고르는 알약이 없어
    // 첫 줄만 읽으면 나머지 계약의 글을 볼 길이 없다.
    // 값·수수료·미팅 저장(ensureEntryId·saveOrCreate)은 이 값을 보지 않고 계속 entryId(정책 행)만 쓴다.
    const historyOwnerIds = config.filterHistoryRows ? uniqueEntryIds(config.filterHistoryRows(rows))
      : policyRows.length > 1 ? uniqueEntryIds(policyRows) : null;
    const historyEntryId = historyOwnerIds ? (historyOwnerIds[0] ?? "") : entryId;
    const historyOwnerKey = historyOwnerIds ? JSON.stringify(historyOwnerIds) : "";

    // NO.125 반려 재작업: 수식 평가 바탕 행 — 전체 탭과 동일 문맥(경정청구 행+공통 칸 채움)을
    // 어느 화면에서든 재현한다(대웅글로벌: 일루아 탭·일루아 앱 카드가 전체 탭과 딴 값이던 원인).
    const evalBase = useMemo(
      () => buildGovEvalBase(rows as ReadonlyArray<{ domain?: string; row?: unknown }>, primaryRow as Record<string, unknown>, COMMON_BASIC_FIELD_SPECS),
      [rows, primaryRow],
    );

    // 값 편집 가능 = 앱이 편집 허용 && (관리자 || 일반 사용자 편집 옵트인). 하이브는 editable=false → 항상 보기 전용.
    // NO.119: allowNonAdminEdit(ERP·일루아) 로 일반 사용자도 값 수정·신규 추가 가능. 구조 편집은 아래 259행에서 실제 isAdmin 유지.
    const canEditValues = config.editable && (isAdmin || config.allowNonAdminEdit === true);
    // 댓글(히스토리) 작성 가능 = 보기전용 앱이 아니면 허용 — 값 편집(canEditValues)과 분리.
    // 하이브는 editable:false(값 잠금) + commentsReadOnly 미설정(댓글 개방)으로 여기만 열린다.
    const canWriteHistory = config.commentsReadOnly !== true;
    // 히스토리 게이트 — 항목 없어도 편집 가능하면 첫 메모 입력(저장 시 항목 자동생성). 보기 전용은 기존대로 입력 없음.
    // 식별값(사업자번호/연락처)이 없어도 열린다 — 자동생성 항목은 앵커 꼬리표(_anchorRef, 각 앱 prefill 부여)로
    // 원래 회사와 묶여 고아가 되지 않는다(재작업 2026-07-15, 노션 반려 지적 반영).
    // 상세창이 분야 행 목록을 못 불러왔나 — 상자가 없는 호출부는 항상 거짓이라 동작 그대로.
    const { rowsLoadFailed } = useDetailLoadState();
    // 계약 목록을 못 불러와 계약이 하나도 안 보이면 4개 탭(계약·정산·환불·미팅) 입력을 잠근다 — 히스토리 탭과 같은 조건.
    // 거기 저장하면 새 계약 줄이 만들어진다(10/15 계약 중복 생성). 이미 계약이 보이면 잠그지 않는다.
    const contractLocked = resolveContractLock({ rowsLoadFailed, policyRowCount: policyRows.length });
    // 잠기기 전에 받아 둔 저장 함수(옛 렌더의 클로저)가 잠긴 뒤에 불려도 막을 수 있게 가장 최근 판정을 ref 에 둔다.
    // 그려지는 즉시 갱신한다 — 효과로 미루면 입력칸이 사라지는 그 커밋 안에서 불리는 저장이 낡은 값을 본다.
    const lockedRef = useRef(contractLocked);
    lockedRef.current = contractLocked;
    // 입력하던 중에 잠겼거나 잠긴 뒤 저장이 들어와 값을 버렸다 — 위쪽 빨간 줄에 안내를 한 번만 띄운다.
    const [lockDropped, setLockDropped] = useState(false);
    // 4개 탭 안에서 글자를 치는 중인가(아직 칸을 떠나 저장하기 전).
    const typingRef = useRef(false);
    useEffect(() => {
      if (!contractLocked) {
        setLockDropped(false);
        return;
      }
      if (typingRef.current) {
        typingRef.current = false;
        setLockDropped(true);
      }
    }, [contractLocked]);
    const historyGate = resolveHistoryGate({ entryId: historyEntryId, canEditValues, canWriteHistory, hasCreateContract: Boolean(config.createContract), rowsLoadFailed });
    const MeetingsTab = adapter.components.MeetingsTab as ComponentType<{ rawValue: unknown; onSave: (json: string) => void; readOnly?: boolean; entryId?: string }>;

    const historyAdapter = useMemo<HistoryAdapter>(() => {
      const url = config.commentsPath(historyEntryId);
      const ro = config.commentsReadOnly === true;
      const blocked = async (): Promise<UnifiedComment[]> => {
        throw new Error("이 앱에서는 정부지원금 히스토리를 작성할 수 없습니다. ERP 또는 일루아에서 작성해 주세요.");
      };
      const legacy: HistoryAdapter = {
        fetch: async () => {
          const res = await fetch(url, { cache: "no-store" });
          return { comments: await commentsJson(res) };
        },
        create: ro
          ? (async () => blocked())
          : async ({ text, category }) =>
              commentsJson(await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, category }) })),
        edit: ro
          ? (async () => blocked())
          : async ({ commentId, text }) =>
              commentsJson(await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ commentId, text }) })),
        remove: ro
          ? (async () => blocked())
          : async ({ commentId }) =>
              commentsJson(await fetch(url, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ commentId }) })),
        uploadImage: async (file: File) => {
          const fd = new FormData();
          const ext = file.name.split(".").pop() || "png";
          fd.append("file", file, `paste_${Date.now()}.${ext}`);
          const res = await fetch(config.uploadPath ?? "/api/upload", { method: "POST", body: fd });
          const j = await res.json().catch(() => null);
          if (!j?.success || !j?.data?.url) throw new Error("이미지 업로드에 실패했습니다.");
          return j.data.url as string;
        },
      };
      if (!historyOwnerIds) return legacy;

      // ── 히스토리 소유 항목 분리(filterHistoryRows 주입 시에만) ──
      // 가져오기: 소유 항목마다 댓글을 받아 합친다. 하나라도 실패하면 일부만 보여 주지 않고 통째로 실패시킨다.
      // 만들기: 히스토리 대표(첫 항목)에 쓴다. 수정·삭제: "댓글 id → 소유 항목"으로만 보낸다. 이 대응은 아래 항목별 목록에서 그때그때 만든다.
      // 주인을 못 찾거나 둘 이상이면 아무것도 쓰지 않고 실패 — 다른 계약에 잘못 쓰는 것을 막는다.
      // 쓰기가 끝나면 합쳐진 목록을 전부 다시 받아 돌려준다(한 항목의 응답만 쓰면 다른 항목 글이 사라져 보인다).
      // ★쓰기가 성공한 뒤의 다시 받기 실패는 거절하지 않는다 — HistoryPanel 은 create 가 거절되면 입력 글을 되살리고
      //  재시도를 권해, 이미 저장된 글이 한 번 더 올라간다. 대신 쓰기 응답(그 항목의 확정 목록) + 다른 항목의 마지막 완전한 목록을 합쳐 돌려준다.
      const ownerIds = historyOwnerIds;
      // 항목별로 마지막에 확인한 "완전한" 목록 — 가져오기가 전부 성공했을 때와 쓰기 응답으로만 바뀐다(일부만 받은 결과는 넣지 않는다).
      const snapshots = new Map<string, UnifiedComment[]>();
      // 항목별 목록이 바뀐 횟수 — 가져오기가 도는 사이 쓰기 응답이나 다른 가져오기가 먼저 반영됐는지 알아보는 표.
      const versions = new Map<string, number>();
      const setSnapshot = (id: string, list: UnifiedComment[]) => {
        snapshots.set(id, list);
        versions.set(id, (versions.get(id) ?? 0) + 1);
      };
      const mergedSnapshots = (): UnifiedComment[] => ownerIds.flatMap((id) => snapshots.get(id) ?? []);
      const loadAll = async (): Promise<UnifiedComment[]> => {
        const started = ownerIds.map((id) => versions.get(id) ?? 0);
        const lists = await Promise.all(
          ownerIds.map(async (id) => commentsJson(await fetch(config.commentsPath(id), { cache: "no-store" }))),
        );
        // 받는 사이 그 항목이 이미 바뀌었으면(쓰기 확정 응답·먼저 끝난 가져오기) 이 결과는 낡았을 수 있어 덮어쓰지 않는다.
        lists.forEach((list, i) => {
          if ((versions.get(ownerIds[i]) ?? 0) === started[i]) setSnapshot(ownerIds[i], list);
        });
        return mergedSnapshots();
      };
      const reloadAfterWrite = async (): Promise<UnifiedComment[]> => {
        try {
          return await loadAll();
        } catch {
          return mergedSnapshots();
        }
      };
      const ownerOf = (commentId: string): string => {
        const owners = commentId ? ownerIds.filter((id) => snapshots.get(id)?.some((c) => commentIdOf(c) === commentId)) : [];
        if (owners.length === 0) {
          throw new Error("이 글이 어느 계약의 기록인지 확인할 수 없어 수정·삭제를 막았습니다. 화면을 새로 고친 뒤 다시 시도해 주세요.");
        }
        if (owners.length > 1) {
          throw new Error("같은 번호의 글이 여러 계약 기록에 있어 어느 쪽인지 확정할 수 없어 수정·삭제를 막았습니다.");
        }
        return owners[0];
      };
      return {
        ...legacy,
        fetch: async () => ({ comments: await loadAll() }),
        create: ro
          ? legacy.create
          : async ({ text, category }) => {
              // 다른 항목의 목록을 한 번도 못 받았으면 쓰기 전에 받는다 — 쓰고 나서 다시 받기가 실패해도 돌려줄 완전한 목록을 갖추려고.
              // 여기서 실패하면 아직 아무것도 쓰지 않았으니 그대로 거절한다(재시도해도 중복이 없다).
              if (ownerIds.some((id) => id !== historyEntryId && !snapshots.has(id))) await loadAll();
              setSnapshot(historyEntryId, await commentsJson(await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, category }) })));
              return reloadAfterWrite();
            },
        edit: ro
          ? legacy.edit
          : async ({ commentId, text }) => {
              const owner = ownerOf(commentId);
              setSnapshot(owner, await commentsJson(await fetch(config.commentsPath(owner), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ commentId, text }) })));
              return reloadAfterWrite();
            },
        remove: ro
          ? legacy.remove
          : async ({ commentId }) => {
              const owner = ownerOf(commentId);
              setSnapshot(owner, await commentsJson(await fetch(config.commentsPath(owner), { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ commentId }) })));
              return reloadAfterWrite();
            },
      };
    }, [historyEntryId, historyOwnerKey]);

    async function ensureEntryId(): Promise<string> {
      if (entryId) return entryId;
      if (createdIdRef.current) return createdIdRef.current;
      // 계약 목록을 못 불러와 줄이 없어 보이는 중에는 새 줄을 만들지 않는다(잠기기 전에 받아 둔 저장이 늦게 불린 경우).
      if (lockedRef.current) throw new ContractLockedError();
      if (!config.createContract) throw new Error("이 앱에서는 새 계약을 만들 수 없습니다.");
      if (!createPromiseRef.current) {
        createPromiseRef.current = config
          .createContract(primaryRow)
          .then((id) => {
            createdIdRef.current = id;
            return id;
          })
          .catch((e) => {
            createPromiseRef.current = null;
            throw e;
          });
      }
      return createPromiseRef.current;
    }

    async function saveOrCreate(key: string, value: string | number | boolean | null, ownerId = entryId) {
      if (!config.savePolicyField) return;
      // 잠긴 뒤에 늦게 들어온 저장 — 값은 저장하지 않고 안내 한 줄만(오류 문구·재시도 없음).
      if (!entryId && !createdIdRef.current && lockedRef.current) {
        setLockDropped(true);
        return;
      }
      setErr(null);
      try {
        const id = ownerId || (await ensureEntryId());
        await config.savePolicyField(id, key, value);
        onSaved?.();
      } catch (e) {
        setErr(e instanceof Error ? e.message : "저장에 실패했습니다.");
      }
    }

    // 어댑터가 공급하는 기본정보 정의 기반 조건 옵션(ERP가 conditionBasicDomain 주입 시 사용).
    const [condFromDefs, setCondFromDefs] = useState<Array<{ key: string; label: string; options?: Array<{ value: string; badgeClass?: string }> }> | null>(null);
    useEffect(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const a = adapter as any;
      const fn = a?.conditionFieldOptionsFor as ((defs: unknown[]) => Array<{ key: string; label: string; options?: Array<{ value: string; badgeClass?: string }> }>) | undefined;
      const load = a?.api?.loadBasicFieldDefs as ((d: string) => Promise<unknown[]>) | undefined;
      if (!config.enableConditionalFormula || !fn || !load || !config.conditionBasicDomain) {
        setCondFromDefs(null);
        return;
      }
      let alive = true;
      Promise.resolve(load(config.conditionBasicDomain))
        .then((defs: unknown[]) => { if (alive) setCondFromDefs(fn(defs)); })
        .catch(() => {});
      return () => { alive = false; };
    }, [adapter, config.conditionBasicDomain, config.enableConditionalFormula]);

    // ── 차수 합치기 ────────────────────────────────────────────────────────────
    // 그 회사의 계약 줄 전부에서 같은 종류 차수를 모아 한 목록으로 보여 준다(오래된 것부터 —
    // 번호를 그 자리로 매기고, 화면은 최신이 맨 위로 뒤집힌다). 합쳐 **보여 줄 뿐** 자료는 옮기지
    // 않는다: 차수 id 에 주인 줄 번호를 박아 두고, 저장할 때 원래 id·원래 줄로 되돌린다.
    // (ERP 판과 같은 구조 — 노션 「컨설턴트 앱 상세정보에 계약 1 / 계약 2 탭이 남아 있고 삭제되지 않는 오류」)
    const mergedTiers = useMemo(() => {
      const src = policyRows.map((r) => ({ entryId: r.entryId, row: (r.row ?? {}) as Record<string, unknown> }));
      const out: Record<string, string | null> = {};
      for (const key of TIER_KEYS) {
        // 어느 줄에도 저장된 값이 아예 없으면(계약 줄 0건 포함) null — 정산 탭이 「처음 쓰는 회사」로
        // 빈 차수 1개를 띄운다. 분명한 `[]`(지운 뒤)만 빈 목록으로 남는다. (parseTiersKeepEmpty)
        // 환불만은 저장된 적이 없어도 빈 목록이다 — 환불이 없는 회사에 빈 「1차 환불」 카드를 세우지 않는다
        // (ERP 환불정보 「0개 차수」와 같게. ERP 도 첫 입력 칸은 계약·정산에만 띄운다).
        const neverSaved = src.every(({ row }) => {
          const v = row[key];
          return v === null || v === undefined || (typeof v === "string" && v.trim() === "");
        });
        out[key] = neverSaved && key !== "환불정보_차수" ? null : JSON.stringify(mergeTiersAcrossRows(src, key).tiers);
      }
      return out;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [policyKey]);

    /** 합친 목록이 저장될 때 — 앞 저장이 끝난 뒤에 차례로 보낸다. 앞 저장이 실패해도 뒤 저장은 보낸다. */
    function saveMergedTiers(key: string, json: string, previousJson?: string): Promise<void> {
      const run = tierSaveChainRef.current.then(() => saveMergedTiersNow(key, json, previousJson));
      tierSaveChainRef.current = run.catch(() => {});
      return run;
    }

    /** 줄마다 나눠 저장한다. 이번 수정으로 바뀐 줄만 실제로 보낸다. */
    async function saveMergedTiersNow(key: string, json: string, previousJson?: string) {
      if (!config.savePolicyField) return;
      setErr(null);
      let parsed: unknown;
      try {
        parsed = JSON.parse(json);
      } catch {
        setErr("차수 값을 읽지 못했습니다.");
        return;
      }
      const saved = Array.isArray(parsed) ? (parsed as Record<string, unknown>[]) : [];
      const owners = policyOwnerIds;
      if (owners.length === 0) {
        // 계약 줄이 아직 없다 — 기존 길(첫 저장 때 자동 생성)로 넘긴다.
        await saveOrCreate(key, json);
        return;
      }
      const byOwner = splitMergedTiers(saved, owners);
      // 비교 기준은 화면이 이번 수정 직전에 보여 주던 목록이다(SettlementInfoTab persist 가 함께 넘긴다).
      // 서버 값을 짐작해(rows·방금 저장한 값) 비교하면 저장 중 되돌림을 건너뛰거나, 하위 탭을 다시 열어
      // 옛 값을 보는 화면이 손대지 않은 줄을 옛 값으로 덮는다(4회차 리뷰). 못 받았으면 rows 와 비교한다.
      const previous = previousJson === undefined ? null : parseTierArray(previousJson);
      const beforeByOwner = previous ? splitMergedTiers(previous, owners) : null;
      // ★어느 줄이 실제로 써졌는지 센다. 중간에 실패해도 **이미 써진 것은 화면에 반영**해야
      //   한다 — 안 그러면 화면은 옛 상태를 계속 보여 주고 서버만 바뀐 「반쪽 저장」이 된다.
      //   실패한 줄은 건수를 들어 알린다.
      const wrote: string[] = [];
      const failed: string[] = [];
      let firstError = "";
      for (const [ownerId, tiers] of byOwner) {
        const mark = `${key}|${ownerId}`;
        const before = beforeByOwner
          ? (beforeByOwner.get(ownerId) ?? [])
          : parseTierArray((policyRows.find((r) => r.entryId === ownerId)?.row ?? {})[key]);
        // 안 바뀐 줄은 건드리지 않는다 — 화면이 떨군 키·빈 칸 채움 때문에 글자 비교로는 늘 「바뀜」이라
        // 화면과 같은 규칙으로 맞춰 본다(독립 리뷰 P1-1). 바뀐 줄은 화면 값 그대로 — 알약 시절과 같다.
        if (!failedTierSavesRef.current.has(mark) && !tierListChanged(before, tiers)) continue;
        const after = JSON.stringify(tiers);
        try {
          await config.savePolicyField(ownerId, key, after);
          failedTierSavesRef.current.delete(mark);
          wrote.push(ownerId);
        } catch (e) {
          failedTierSavesRef.current.add(mark);
          failed.push(ownerId);
          if (!firstError) firstError = e instanceof Error ? e.message : "저장에 실패했습니다.";
        }
      }
      if (failed.length > 0) {
        setErr(
          `계약 ${failed.length}건의 차수를 저장하지 못했습니다${wrote.length > 0 ? ` (${wrote.length}건은 저장됨)` : ""}. ` +
          `${firstError} 화면을 새로 고쳐 실제 저장된 값을 확인해 주세요.`,
        );
      }
      // 성공·실패와 무관하게 다시 읽는다 — 화면이 서버와 어긋난 채로 남지 않게.
      if (wrote.length > 0 || failed.length > 0) onSaved?.();
    }

    /** 합친 차수 id 에 박힌 주인 줄과 원래 차수 id. **자리(index)로 찾지 않는다** —
     *  차수를 지운 직후 자리가 밀려 엉뚱한 줄을 가리키는 문제를 막는다(ERP 판 독립 리뷰 F6).
     *  파트너 정산 뱃지는 `entryId + 원래 tierId` 로 붙으므로 둘 다 되돌려 넘겨야 한다. */
    function ownerOfTier(mergedId: string): { entryId: string; tierId: string } {
      const ref = parseMergedTierId(mergedId);
      const owner = (ref && policyOwnerIds[ref.ownerIndex]) || policyOwnerIds[0] || entryId;
      return { entryId: owner, tierId: ref ? ref.originalId : mergedId };
    }

    /** 그 계약 줄의 비율·조건 수식이 깔고 읽을 바탕. 상세를 연 줄이 다른 계약 줄이면 그 계약이 가진 칸은 뺀다 —
     *  이 줄의 빈 비율 칸에 남의 계약금·수수료가 섞여 자동 저장된다. 회사 공통 칸(경정청구 줄·목록에만 있는 칸)은 남긴다. */
    function evalBaseFor(ownerId: string): Record<string, unknown> {
      const opened = policyRows.find((r) => r.entryId !== ownerId && r.entryId === primaryRow["_id"])?.row;
      if (!opened) return evalBase;
      const own = Object.entries(primaryRow as Record<string, unknown>).filter(([k]) => !(k in opened));
      return buildGovEvalBase(rows as ReadonlyArray<{ domain?: string; row?: unknown }>, Object.fromEntries(own), COMMON_BASIC_FIELD_SPECS);
    }

    /** 수수료 비율은 **그 차수가 실제로 속한 계약 줄** 기준으로 — 합치면서 대표 줄 비율이
     *  남의 줄 차수에 쓰이던 것을 막는다(ERP 판 독립 리뷰 F3, 돈 칸). */
    const rateRowForTier = (tier: Record<string, unknown>) => {
      const ref = parseMergedTierId(tier?.id);
      const owner = ref ? policyOwnerIds[ref.ownerIndex] : undefined;
      const found = owner ? policyRows.find((r) => r.entryId === owner) : undefined;
      return found ? ({ ...evalBaseFor(found.entryId), ...(found.row ?? {}) } as Record<string, unknown>) : null;
    };

    // 저장 약속(Promise)을 그대로 돌려준다 — 호출한 쪽이 끝나기를 기다릴 수 있어야 한다(원래 onSaveFor 와 같은 동작).
    const onSaveTiersFor = (key: string) => (canEditValues ? (json: string, previousJson?: string) => saveMergedTiers(key, json, previousJson) : () => {});
    // 조건 "기준 칸" 표준 후보를 만드는 함수 — 앱(어댑터)이 넘겨줄 때만 쓴다.
    // 화면 부품(@wedly/ui-shared)에서 직접 가져오면, 그 함수가 없는 판을 무는 앱(하이브·일루아 v0.29)이
    // 화면을 열기도 전에 빌드에서 죽는다. 그래서 앱이 주입하는 형태로 받는다.
    // 안 넘기면 빈 목록 → 커스텀 후보만 남아 지금 하이브·일루아 동작과 똑같다.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const basicOptsFn = (adapter as any)?.basicConditionOptionsFromRow as
      | ((row: Record<string, unknown>) => Array<{ key: string; label: string }>)
      | undefined;
    const condOpts = (() => {
      if (condFromDefs) {
        // ERP 경로: 표준 기본정보 칸 + 커스텀(enrich) 합산.
        // 표준 후보는 "정책 행(data)" 기준 — 조건 키는 3앱이 공유하는 정부지원금 데이터에 존재해야
        // 모든 화면에서 같은 값으로 평가된다(NO.125). primaryRow(통합협업 전체 탭=경정청구 행)를 쓰면
        // 52사업장주소지 같은 타 분야 키가 후보로 잡혀, 그 조건이 일루아·정부지원금 문맥에서는
        // 기준 칸이 늘 비어 영영 미발동(항상 기본식)한다.
        // data 는 entry?.row ?? {} 라 항상 객체 — "계약 행 없음" 폴백은 빈 객체 검사로 해야 실제로 동작한다(리뷰 M-3).
        const condRow = data && Object.keys(data).length > 0 ? data : primaryRow;
        const std = basicOptsFn?.(condRow as Record<string, unknown>) ?? [];
        const customKeys = new Set(condFromDefs.map((o) => o.key));
        return [...std.filter((o) => !customKeys.has(o.key)), ...condFromDefs];
      }
      // 어댑터 미공급(하이브·일루아) → 기존 폴백 그대로(변경 금지).
      return config.enableConditionalFormula && config.conditionFieldOptions ? config.conditionFieldOptions(data) : undefined;
    })();

    // 계약/정산/환불 공통 prop — 공용 저장소 설정·합계카드로 3앱 동일 렌더.
    // row: 평가 바탕 행(evalBase = 경정청구 행+primaryRow+공통 칸 채움) + 정산 행(data) — 정산 키가 우선(덮어씀).
    //   conditionValues 는 row 에서 오므로, 조건 기준 칸(27주소지·DB분류·영업담당)이 전 화면에서 채워진다(NO.125 반려 재작업).
    const settlementCommon: Record<string, unknown> = {
      row: { ...evalBaseFor(entryId), ...(data ?? {}) },
      isAdmin: canEditValues,
      readOnly: !canEditValues,
      allowStructureEdit: config.allowStructureEdit && isAdmin,
      columnScopeMode: config.allowStructureEdit ? "erp" : "off",
      // 반올림·내림 항 추가 단추 — 앱이 켤 때만. 안 켜면 단추가 안 뜬다(하이브·일루아).
      allowStepTerms: config.allowStepTerms === true,
      ratioBaseKey: RATIO.baseKey,
      ratioFeeKey: RATIO.feeKey,
      ratioBaseLabel: RATIO.baseLabel,
      ratioFeeLabel: RATIO.feeLabel,
      configApiPath: config.configPath,
      defaultScoreCards: DEFAULT_SCORE_CARDS,
      seedDefaultCardsForAllPrefixes: true,
      addButtonSuffixOverride: "정산",
      enableConditionalFormula: config.enableConditionalFormula,
      conditionFieldOptions: condOpts,
      rateRowForTier,
    };

    // 미팅정보는 미팅이 든 계약 줄을 모두 보여 주고 각자 제 줄에 저장한다 — 계약을 고르는 알약이 없어 첫 줄만 읽으면
    // 나머지 계약의 방문 일정을 볼 길이 없다. 어디에도 없으면 대표 줄 하나(계약 줄이 없으면 첫 저장 때 자동 생성).
    const withMeetings = policyRows.filter((r) => parseTierArray((r.row ?? {})["_meetings"]).length > 0);
    const meetingRows = withMeetings.length > 0 ? withMeetings : [{ entryId, row: data }];

    const lockDroppedMessage = contractLocked && lockDropped ? CONTRACT_LOCK_DROPPED_NOTICE : undefined;
    const shownError = err;

    return (
      <div className="flex flex-col">
        {shownError && (
          <div role="alert" className="mx-4 mt-3 rounded-xl border border-wedly-bd-red bg-wedly-bg-red px-3 py-2 text-[13px] text-wedly-red-ink">
            {shownError}
          </div>
        )}

        {/* 계약 알약 줄(계약 1·2·3 + 추가)은 없앴다 — 노션 「컨설턴트 앱 상세정보에 계약 1 / 계약 2 탭이 남아 있고
            삭제되지 않는 오류」. 한 회사의 계약 줄 여러 개를 알약으로 나눠 보여 주는 바람에 ERP 와 구조가 달랐고,
            값 없는 줄이 빈 「계약 2」 카드로 떠 지울 수도 없었다. 이제 아래에서 차수를 한 목록으로 합쳐 보여 준다. */}

        {/* 하위 탭 바 — 알약형 (히스토리 전용 모드에서는 탭 자체가 없다) */}
        {!historyOnly && !hideSubTabBar && (
          <div className="flex items-center gap-1 overflow-x-auto border-b border-wedly-bd/60 bg-wedly-bg-gray/50 px-4 py-2">
            {displaySubTabs.map(({ key, label }) => (
              <button
                key={key}
                onClick={() => {
                  // 제어 모드여도 내부 상태를 같이 바꾼다 — 바깥이 값을 안 받아 줘도 이 패널이 멈추지 않게.
                  setSubTab(key);
                  if (typeof onSubTabChange === "function") onSubTabChange(key);
                }}
                className={`flex-shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors ${
                  shownSubTab === key ? "bg-wedly-bg-blue text-wedly-accent-ink" : "text-wedly-t2 hover:bg-wedly-bg-gray hover:text-wedly-t2"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {/* 승인 시안(2026-10-17)대로 입력하던 중 끊김 안내는 하위 탭 줄 바로 아래·내용 위에 한 번만 띄운다(다른 오류 줄과 따로). */}
        {lockDroppedMessage && (
          <div role="alert" className="mx-4 mt-4 rounded-xl border border-wedly-bd-red bg-wedly-bg-red px-3 py-2 text-[13px] text-wedly-red-ink">
            {lockDroppedMessage}
          </div>
        )}

        {/* 계약정보·정산정보·환불정보·미팅정보 탭에서 글자를 치는 중인지만 본다 — 치는 중에 목록 받기가 끊기면 값을 저장하지 않고 안내한다.
            칸을 떠나면(저장이 시작되면) 치는 중이 아니다. 히스토리 탭은 따로 본다. */}
        <div
          className="flex-1"
          onInput={() => { if (shownSubTab !== "history") typingRef.current = true; }}
          onBlur={() => { typingRef.current = false; }}
        >
          {contractLocked && shownSubTab !== "history" && (
            <div className={lockDroppedMessage ? "px-4 pb-4 pt-3" : "p-4"}>
              <ContractLoadFailedBox body={CONTRACT_LOCK_BODY} />
            </div>
          )}
          {shownSubTab === "history" && (
            <div className="p-4">
              {historyGate === "panel" ? (
                <HistoryPanel
                  pageId={historyEntryId}
                  adapter={historyAdapter}
                  currentUserName={userName}
                  isAdmin={config.editable || canWriteHistory ? isAdmin : false}
                  ownSource={config.ownSource}
                  enableImagePaste={!config.commentsReadOnly}
                  readOnly={config.commentsReadOnly === true}
                  timeFormatter={timeAgo}
                  pollingIntervalMs={5000}
                  shareEnabled={false}
                  hideCategories
                  draftId={historyEntryId}
                />
              ) : historyGate === "loadFailed" ? (
                <ContractLoadFailedBox body={HISTORY_LOCK_BODY} />
              ) : historyGate === "composer" ? (
                <FirstHistoryComposer
                  onAdd={async (text) => {
                    const id = await ensureEntryId();
                    const res = await fetch(config.commentsPath(id), {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ text }),
                    });
                    if (!res.ok) throw new Error("저장에 실패했습니다.");
                    onSaved?.();
                  }}
                />
              ) : (
                <div className="py-12 text-center text-[13px] text-wedly-muted">아직 남겨진 히스토리가 없습니다.</div>
              )}
            </div>
          )}

          {shownSubTab === "contract" && !contractLocked && (
            <div className="p-4">
              {config.renderSubTabHeader?.({ subTab: "contract", entryId })}
              <SettlementInfoTab {...settlementCommon} rawValue={mergedTiers["계약정보_차수"] ?? null} onSave={onSaveTiersFor("계약정보_차수")} storagePrefix="contract" addButtonSuffixOverride="계약" renderTierBadge={config.renderTierBadge ? (i: number, tid: string, dup?: boolean) => { const o = ownerOfTier(tid); return config.renderTierBadge!({ entryId: o.entryId, kind: "contract", index: i, tierId: o.tierId, tierIdDuplicated: dup }); } : undefined} fieldsApiPath={config.contractFieldsPath} sectionTitle="계약정보" />
            </div>
          )}

          {shownSubTab === "settlement" && !contractLocked && (
            <div className="p-4">
              {config.renderSubTabHeader?.({ subTab: "settlement", entryId })}
              <SettlementInfoTab {...settlementCommon} rawValue={mergedTiers["정산정보"] ?? null} onSave={onSaveTiersFor("정산정보")} storagePrefix="settlement" renderTierBadge={config.renderTierBadge ? (i: number, tid: string, dup?: boolean) => { const o = ownerOfTier(tid); return config.renderTierBadge!({ entryId: o.entryId, kind: "settlement", index: i, tierId: o.tierId, tierIdDuplicated: dup }); } : undefined} fieldsApiPath={config.settlementFieldsPath} sectionTitle="정산정보" />
            </div>
          )}

          {shownSubTab === "refund" && !contractLocked && (
            <div className="p-4">
              {config.renderSubTabHeader?.({ subTab: "refund", entryId })}
              <SettlementInfoTab {...settlementCommon} rawValue={mergedTiers["환불정보_차수"] ?? null} onSave={onSaveTiersFor("환불정보_차수")} storagePrefix="refund" addButtonSuffixOverride="환불" renderTierBadge={config.renderTierBadge ? (i: number, tid: string, dup?: boolean) => { const o = ownerOfTier(tid); return config.renderTierBadge!({ entryId: o.entryId, kind: "refund", index: i, tierId: o.tierId, tierIdDuplicated: dup }); } : undefined} fieldsApiPath={config.refundFieldsPath} sectionTitle="환불정보" />
            </div>
          )}

          {shownSubTab === "meetings" && !contractLocked && (
            <div className="p-4">
              {/* 미팅 부품은 앱이 주입한다 — 안 넣은 앱에서 그대로 그리면 상세창이 통째로 흰 화면이 된다. */}
              {MeetingsTab ? (
                // 대표 줄의 key 는 고정 — 첫 저장으로 줄 번호가 생겨도 입력하던 카드가 다시 그려지지 않게.
                meetingRows.map((r, i) => (
                  <div key={r.entryId === entryId ? "primary" : r.entryId} className={i > 0 ? "mt-6" : undefined}>
                    {i > 0 && <p className="mb-2 text-[13px] font-semibold text-wedly-t2">다른 계약의 방문 일정</p>}
                    <MeetingsTab entryId={r.entryId} readOnly={!canEditValues} rawValue={(r.row ?? {})["_meetings"] ?? null} onSave={canEditValues ? (json: string) => saveOrCreate("_meetings", json, r.entryId) : () => {}} />
                  </div>
                ))
              ) : (
                <p className="text-[13px] text-wedly-muted">이 앱에서는 미팅정보를 볼 수 없습니다.</p>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }
  return GovSubsidyPanel;
}

/** 계약 목록을 못 불러왔을 때 입력 자리를 대신하는 빨간 상자 — 히스토리 탭과 나머지 4개 탭이 같은 모양을 쓴다(본문만 다르다). */
function ContractLoadFailedBox({ body }: { body: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-wedly-bd-red bg-wedly-bg-red px-3 py-3">
      <span className="mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-wedly-red">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
          <path d="M12 9v4" />
          <path d="M12 17h.01" />
        </svg>
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold text-wedly-red-ink break-keep">{CONTRACT_LOAD_FAILED_TITLE}</p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-wedly-t2 break-keep">{body}</p>
      </div>
    </div>
  );
}

/** 항목이 없을 때 첫 히스토리 메모 입력칸 — 저장하면 정부지원금 항목이 자동생성된다. */
function FirstHistoryComposer({ onAdd }: { onAdd: (text: string) => Promise<void> }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function submit() {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    setErr(null);
    try {
      await onAdd(t);
      setText("");
      // 저장 성공 — 부모 새로고침(onSaved)으로 항목이 잡히면 이 컴포저는 패널로 교체된다.
      // 그 사이 빈 입력칸만 보이면 재입력(중복 메모)을 유도하므로 저장됨 안내를 띄운다(코드리뷰 반영).
      setSaved(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "저장에 실패했습니다.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      <p className="text-[12px] text-wedly-muted">계약이 없어도 히스토리를 바로 남길 수 있어요. 첫 메모를 남기면 정부지원금 항목이 자동으로 만들어집니다.</p>
      {saved && (
        <div className="rounded-lg border border-wedly-bd-green bg-wedly-bg-green px-3 py-2 text-[13px] text-wedly-green-ink">
          저장했습니다. 히스토리를 불러오는 중…
        </div>
      )}
      {err && <div role="alert" className="rounded-lg border border-wedly-bd-red bg-wedly-bg-red px-3 py-2 text-[13px] text-wedly-red-ink">{err}</div>}
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        placeholder="히스토리 메모를 입력하세요"
        className="w-full rounded-lg border border-wedly-bd px-3 py-2 text-sm focus:border-wedly-accent focus:outline-none"
        onKeyDown={(e) => {
          // 한글 IME 조합 확정 Enter로 미완성 텍스트가 제출되지 않게 가드(HistoryPanel과 동일 패턴).
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void submit();
          }
        }}
      />
      <div className="flex justify-end">
        <button
          onClick={submit}
          disabled={busy || !text.trim()}
          className="rounded-lg bg-wedly-accent px-4 py-1.5 text-[13px] font-semibold text-white hover:brightness-110 disabled:opacity-40"
        >
          {busy ? "저장 중…" : "히스토리 남기기"}
        </button>
      </div>
    </div>
  );
}
