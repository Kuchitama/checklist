// Vitest の共通セットアップ（vite.config.ts の test.setupFiles）
import "fake-indexeddb/auto";
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Vitest の globals を使っていないため、Testing Library の自動クリーンアップは登録されない。
// 前のテストで描画した DOM が残って次のテストの判定を誤らせないよう、明示的に片付ける。
afterEach(() => {
  cleanup();
});

// matchMedia は常に不一致を返す代わりに置き換える。テストは幅 640px 未満（ボトムシート）を既定にし、広い幅は各テストで差し替える。
// jsdom 30 までは matchMedia がなく、sonner（トースト）がテーマの判定に使うために置いていた。
// jsdom 31 は matchMedia を持ち、幅 1024px として判定する（Issue #120）
window.matchMedia = (query: string) =>
  ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }) as MediaQueryList;

// jsdom にはポインターキャプチャがない。vaul（ボトムシート）がドラッグ判定に使うため、何もしない代わりを置く
for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const) {
  if (!Element.prototype[name]) {
    Element.prototype[name] = (() => false) as never;
  }
}

// アニメーションを止める。jsdom 31 から getComputedStyle の結果が要素の変化に追従するようになり、
// Radix の Presence（ボトムシートやダイアログ）は閉じたときのアニメーション名の変化を見て animationend を待つ。
// jsdom はアニメーションを動かさず animationend を出さないので、閉じた要素がいつまでも残る（Issue #120）。
// animation-name を none にすると、Presence はアニメーションを待たずに外す（jsdom 30 までと同じ）
const noAnimation = document.createElement("style");
noAnimation.textContent = "*, *::before, *::after { animation-name: none !important; }";
document.head.append(noAnimation);
