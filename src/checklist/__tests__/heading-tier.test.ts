// 앱의 글자 층 검사(ERP src/lib/nav/text-tiers.test.ts)는 화면 파일 하나만 읽는다.
// 다른 파일의 클래스 묶음(styles.title)으로 넘긴 제목은 「크기 없음」으로 보여 앱 빌드가 멈춘다 — 여기서 먼저 막는다.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const DIR = join(__dirname, "..");
const TIER: Record<string, string> = { h1: "page", h2: "section", h3: "sub", h4: "sub" };

/** 제목 태그마다 「파일 <태그>」 — 그 태그에 맞는 글자 층을 글자 그대로 적지 않은 것만. */
function headingsWithoutTier(name: string, source: string): string[] {
  return [...source.matchAll(/<(h[1-4])\b([^>]*)>/g)]
    .filter(([, tag, attrs]) => !/className="([^"]*)"/.exec(attrs)?.[1].split(/\s+/).includes(`text-wedly-${TIER[tag]}`))
    .map(([, tag]) => `${name} <${tag}>`);
}

describe("체크리스트 화면의 제목 태그", () => {
  it("글자 층을 태그에 그대로 적는다", () => {
    const files = readdirSync(DIR).filter((f) => f.endsWith(".tsx"));
    const all = files.map((f) => [f, readFileSync(join(DIR, f), "utf8")] as const);
    expect(all.some(([, source]) => /<h2\b/.test(source))).toBe(true);
    expect(all.flatMap(([f, source]) => headingsWithoutTier(f, source))).toEqual([]);
  });

  it("다른 파일의 클래스로 넘긴 제목과 층이 다른 제목을 잡는다", () => {
    expect(headingsWithoutTier("a.tsx", `<h2 id={x} className={styles.title}>가</h2>`)).toEqual(["a.tsx <h2>"]);
    expect(headingsWithoutTier("a.tsx", `<h4 className="text-wedly-page">가</h4>`)).toEqual(["a.tsx <h4>"]);
    expect(headingsWithoutTier("a.tsx", `<h2 className="m-0 text-wedly-section">가</h2>`)).toEqual([]);
  });
});
