// 체크리스트에 올리는 사진·PDF·엑셀 파일 검사(순수 모듈, React 없음).

/** 올릴 엑셀 크기 한도 — 1MB. */
export const MAX_EXCEL_BYTES = 1_048_576;

/** 사진·PDF 업로드 디코드 상한(5MB) — 리포트 앱 CHECKLIST_MEDIA_MAX_BYTES 와 일치. */
export const MAX_CHECKLIST_MEDIA_BYTES = 5 * 1024 * 1024;
/** 압축 전 휴대폰 고화질 사진 허용 상한(20MB). */
const MAX_RAW_IMAGE_BYTES = 20 * 1024 * 1024;

const IMAGE_MIMES: ReadonlySet<string> = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif)$/i;
const PDF_EXT_RE = /\.pdf$/i;
const XLSX_EXT_RE = /\.xlsx$/i;
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function isChecklistImageFile(file: { name: string; type?: string }): boolean {
  const mime = (file.type ?? "").split(";")[0].trim().toLowerCase();
  return IMAGE_MIMES.has(mime) || IMAGE_EXT_RE.test(file.name);
}

/** 사진(JPG·PNG·WEBP·GIF)·PDF·엑셀(.xlsx) 업로드 파일 검사. */
export function checkChecklistUploadFile(file: { name: string; size: number; type?: string }): string | null {
  const mime = (file.type ?? "").split(";")[0].trim().toLowerCase();
  const isImage = isChecklistImageFile(file);
  const isPdf = mime === "application/pdf" || PDF_EXT_RE.test(file.name);
  const isXlsx = mime === XLSX_MIME || XLSX_EXT_RE.test(file.name);
  if (!isImage && !isPdf && !isXlsx) {
    return "사진(JPG·PNG·WEBP)·PDF 파일만 올릴 수 있습니다.";
  }
  if (file.size <= 0) return "비어 있는 파일입니다.";
  if (isXlsx && file.size > MAX_EXCEL_BYTES) return "엑셀 파일이 너무 큽니다 — 1MB 이하만 올릴 수 있습니다.";
  if (isPdf && file.size > MAX_CHECKLIST_MEDIA_BYTES) return "PDF 파일이 너무 큽니다 — 5MB 이하만 올릴 수 있습니다.";
  if (isImage && file.size > MAX_RAW_IMAGE_BYTES) return "사진 파일이 너무 큽니다 — 20MB 이하 사진만 올릴 수 있습니다.";
  return null;
}

export function checkExcelFile(file: { name: string; size: number }): string | null {
  if (!/\.xlsx$/i.test(file.name)) return "엑셀 파일(.xlsx)만 올릴 수 있습니다.";
  if (file.size <= 0) return "비어 있는 파일입니다.";
  if (file.size > MAX_EXCEL_BYTES) return "파일이 너무 큽니다 — 1MB 이하 엑셀만 올릴 수 있습니다.";
  return null;
}
