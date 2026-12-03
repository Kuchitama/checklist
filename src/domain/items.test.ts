import { describe, expect, it } from "vitest";
import { makeItem, makeSubItem, makeWithSubItems } from "@/test/fixtures";
import { countProgress, syncParent } from "./items";

describe("syncParent（データ設計書 4.4 節）", () => {
  it("子がすべてチェック済みなら親もチェック済みで、checkedAt は子の最大値", () => {
    const parent = makeItem({
      id: "p",
      children: [
        makeSubItem({ id: "a", checked: true, checkedAt: "2026-11-02T00:00:00.000Z" }),
        makeSubItem({ id: "b", checked: true, checkedAt: "2026-11-03T09:00:00.000Z" }),
        makeSubItem({ id: "c", checked: true, checkedAt: "2026-11-01T00:00:00.000Z" }),
      ],
    });

    expect(syncParent(parent)).toMatchObject({
      checked: true,
      checkedAt: "2026-11-03T09:00:00.000Z",
    });
  });

  it("未チェックの子が 1 つでもあれば、チェック済みだった親も未チェックで checkedAt は null", () => {
    const parent = makeItem({
      id: "p",
      checked: true,
      checkedAt: "2026-11-03T00:00:00.000Z",
      children: [
        makeSubItem({ id: "a", checked: true, checkedAt: "2026-11-02T00:00:00.000Z" }),
        makeSubItem({ id: "b" }),
      ],
    });

    expect(syncParent(parent)).toMatchObject({ checked: false, checkedAt: null });
  });

  it("子がない項目は、その時点の状態をそのまま持つ", () => {
    const checked = makeItem({ id: "p", checked: true, checkedAt: "2026-11-03T00:00:00.000Z" });
    const unchecked = makeItem({ id: "q" });

    expect(syncParent(checked)).toEqual(checked);
    expect(syncParent(unchecked)).toEqual(unchecked);
  });

  it("子の内容と順序は変えない", () => {
    const parent = makeWithSubItems().items[1];
    if (!parent) throw new Error("固定データがない");

    expect(syncParent(parent).children).toEqual(parent.children);
  });
});

describe("countProgress（要件 FR-07、データ設計書 4.4 節）", () => {
  it("子を持たない項目とすべてのサブ項目を数え、子を持つ項目自身は数えない", () => {
    // 転居届（済）、荷造り（子 3、うち 1 済）、鍵の返却
    expect(countProgress(makeWithSubItems().items)).toEqual({ done: 2, total: 5 });
  });

  it("項目が 0 件なら 0 / 0", () => {
    expect(countProgress([])).toEqual({ done: 0, total: 0 });
  });

  it("チェックの判定を差し替えられる（楽観更新の表示値で数える）", () => {
    const items = makeWithSubItems().items;
    const optimistic = new Set(["w2b", "w3"]);

    expect(countProgress(items, (item) => optimistic.has(item.id) || item.checked)).toEqual({
      done: 4,
      total: 5,
    });
  });
});
