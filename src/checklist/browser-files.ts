// 체크리스트 사진 줄이기·읽기·내려받기·인쇄 — 브라우저에서만 쓰는 도구(React 없음).
import { isChecklistImageFile } from "./form-state";

const IMAGE_COMPRESS_TRIGGER_BYTES = 1_200_000;
const IMAGE_MAX_EDGE_PX = 2000;

/** 휴대폰 고화질 사진(1.2MB 초과 JPEG·PNG·WEBP)을 전송 전 최대 2000px JPEG 로 줄인다. 실패하면 원본을 쓴다. */
export async function compressImageIfNeeded(file: File): Promise<Blob> {
  const mime = (file.type || "").split(";")[0].trim().toLowerCase();
  if (!isChecklistImageFile(file) || mime === "image/gif" || file.size <= IMAGE_COMPRESS_TRIGGER_BYTES) return file;
  if (typeof document === "undefined" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return file;
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("img-load"));
      el.src = url;
    });
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (w <= 0 || h <= 0) return file;
    const scale = Math.min(1, IMAGE_MAX_EDGE_PX / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (blob && blob.size > 0 && blob.size < file.size) return blob;
    return file;
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function readAsBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read"));
    reader.onload = () => {
      const s = typeof reader.result === "string" ? reader.result : "";
      const i = s.indexOf(",");
      if (i >= 0 && i + 1 < s.length) resolve(s.slice(i + 1));
      else reject(new Error("empty"));
    };
    reader.readAsDataURL(file);
  });
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** 숨은 같은-출처 iframe(srcdoc, 스크립트 없음)에 A4 PNG 이미지를 띄워 인쇄한다(CSP frame-src blob: 미사용). */
export function printPngBlob(blob: Blob): Promise<void> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";

    let cleaned = false;
    let settled = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      clearTimeout(fallbackTimer);
      iframe.remove();
      URL.revokeObjectURL(url);
    };
    const fail = (err: unknown) => {
      cleanup();
      if (!settled) {
        settled = true;
        reject(err);
      }
    };
    const fallbackTimer = setTimeout(() => {
      fail(new Error("print-timeout"));
    }, 60_000);

    iframe.onload = () => {
      const win = iframe.contentWindow;
      const img = iframe.contentDocument?.querySelector("img");
      if (!win || !img) {
        fail(new Error("print-frame"));
        return;
      }
      const doPrint = () => {
        win.addEventListener("afterprint", cleanup, { once: true });
        try {
          win.focus();
          win.print();
          if (!settled) {
            settled = true;
            resolve();
          }
        } catch (err) {
          fail(err);
        }
      };
      if (img.complete) {
        if (img.naturalWidth > 0) doPrint();
        else fail(new Error("print-img"));
      } else {
        img.addEventListener("load", doPrint, { once: true });
        img.addEventListener("error", () => fail(new Error("print-img")), { once: true });
      }
    };

    iframe.srcdoc =
      `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4;margin:0}html,body{margin:0;padding:0}img{display:block;width:210mm;height:297mm;object-fit:contain}</style></head><body><img src="${url}" alt=""/></body></html>`;
    document.body.appendChild(iframe);
  });
}
