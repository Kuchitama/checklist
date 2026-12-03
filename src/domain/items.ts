/**
 * 親子のチェック連動と進捗の数え方（データ設計書 4.4 節、要件 FR-07、FR-25）。
 */
import type { ChecklistItem, ChecklistSubItem } from "./types";

/**
 * 子を持つ項目（親）の checked と checkedAt を子から決め直す。
 * すべての子がチェック済みなら checked、checkedAt は子の checkedAt の最大値（ISO 8601 UTC は文字列比較で大小が決まる）。
 * 子を持たない項目はそのまま返す（子を全部消した親は、その時点の状態を持ったまま通常の項目になる）
 */
export function syncParent(item: ChecklistItem): ChecklistItem {
  if (item.children.length === 0) return item;
  const checked = item.children.every((child) => child.checked);
  const checkedAt = checked
    ? item.children.reduce<string | null>(
        (max, child) =>
          child.checkedAt !== null && (max === null || child.checkedAt > max)
            ? child.checkedAt
            : max,
        null,
      )
    : null;
  return { ...item, checked, checkedAt };
}

/**
 * 進捗を数える。子を持たない項目と、すべてのサブ項目を数え、子を持つ項目自身は数えない。
 * isChecked は楽観更新中の値を反映するために差し替えられる（既定は保存済みの checked）
 */
export function countProgress(
  items: ChecklistItem[],
  isChecked: (item: ChecklistItem | ChecklistSubItem) => boolean = (item) => item.checked,
): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const item of items) {
    const leaves = item.children.length === 0 ? [item] : item.children;
    for (const leaf of leaves) {
      total += 1;
      if (isChecked(leaf)) done += 1;
    }
  }
  return { done, total };
}
