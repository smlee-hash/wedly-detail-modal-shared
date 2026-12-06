// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { selfHostedFileUrl } from "./FilesTab";

const setOrigin = (origin: string) => {
  vi.stubGlobal("location", new URL(origin));
};

describe("FilesTab selfHostedFileUrl — 형제 WEDLY 앱 업로드 주소를 자기 앱 경로로", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("컨설턴트 앱 회사 주소(consultant.wedly.kr) 업로드 절대주소 → 상대경로 (NO.201)", () => {
    setOrigin("https://wedly-erp-production.up.railway.app/");
    expect(selfHostedFileUrl("https://consultant.wedly.kr/api/upload/abc123")).toBe("/api/upload/abc123");
    expect(selfHostedFileUrl("https://CONSULTANT.WEDLY.KR/api/upload/abc123?w=480#page=2")).toBe(
      "/api/upload/abc123?w=480#page=2",
    );
  });

  it("기존 주소(wedly-illua-collab-production.up.railway.app)도 그대로 유지 (NO.201)", () => {
    setOrigin("https://consultant.wedly.kr/");
    expect(selfHostedFileUrl("https://wedly-illua-collab-production.up.railway.app/api/upload/old1")).toBe(
      "/api/upload/old1",
    );
    expect(selfHostedFileUrl("https://consultant.wedly.kr/api/upload/same1")).toBe(
      "https://consultant.wedly.kr/api/upload/same1",
    );
  });

  it("consultant.wedly.kr 라도 http·포트·다른 경로·하위도메인·유사 호스트는 바꾸지 않는다 (NO.201)", () => {
    setOrigin("https://wedly-erp-production.up.railway.app/");
    for (const original of [
      "http://consultant.wedly.kr/api/upload/abc",
      "https://consultant.wedly.kr:8443/api/upload/abc",
      "https://consultant.wedly.kr/api/other/abc",
      "https://consultant.wedly.kr/api/upload/a/b",
      "https://evil.consultant.wedly.kr/api/upload/abc",
      "https://xconsultant.wedly.kr/api/upload/abc",
      "https://consultant.wedly.kr.evil.com/api/upload/abc",
    ]) {
      expect(selfHostedFileUrl(original)).toBe(original);
    }
  });
});
