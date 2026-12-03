/**
 * サブ項目（M6、要件 FR-11、FR-25）に関するドメイン層の振る舞い。データ設計書 4 章、4.1 節、4.3 節、4.4 節
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import {
  makeChecklist,
  makeChecklistInput,
  makeItem,
  makeSubItem,
  makeWithSubItems,
} from "@/test/fixtures";
import {
  createChecklist,
  duplicateChecklist,
  importChecklist,
  resetChecklist,
  searchChecklists,
  toggleItem,
  updateChecklist,
} from "./checklists";
import { ChecklistNotFoundError, ChecklistValidationError } from "./errors";
import type { ChecklistItemInput, ChecklistSubItemInput } from "./types";

const NOW = "2026-11-05T01:02:03.004Z";
const LIST = "with-sub-items";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});

afterEach(async () => {
  vi.useRealTimers();
  await db.checklists.clear();
});

/** 添字の要素を返す。なければテストを失敗させる */
const at = <T>(xs: readonly T[], i: number): T => {
  const x = xs[i];
  if (x === undefined) throw new Error(`添字 ${i} の要素がない`);
  return x;
};

const stored = async (id = LIST) => {
  const list = await db.checklists.get(id);
  if (!list) throw new Error("リストがない");
  return list;
};

const sub = (title: string, id?: string): ChecklistSubItemInput => ({
  ...(id === undefined ? {} : { id }),
  title,
  note: "",
  url: null,
  dueDate: null,
});

const item = (
  title: string,
  children: ChecklistSubItemInput[] = [],
  id?: string,
): ChecklistItemInput => ({ ...sub(title, id), children });

describe("toggleItem（データ設計書 4.4 節）", () => {
  beforeEach(async () => {
    await db.checklists.put(makeWithSubItems());
  });

  it("サブ項目をチェックすると、そのサブ項目が変わり、親は子から決め直す（未チェックの子が残れば未チェック）", async () => {
    await toggleItem(LIST, "w2b", true);

    const parent = at((await stored()).items, 1);
    expect(parent.children.map((c) => [c.id, c.checked, c.checkedAt])).toEqual([
      ["w2a", true, "2026-11-02T00:00:00.000Z"],
      ["w2b", true, NOW],
      ["w2c", false, null],
    ]);
    expect(parent).toMatchObject({ checked: false, checkedAt: null });
    expect((await stored()).updatedAt).toBe(NOW);
  });

  it("最後の未チェックのサブ項目をチェックすると、親もチェック済みになり checkedAt は子の最大値", async () => {
    await toggleItem(LIST, "w2b", true);
    await toggleItem(LIST, "w2c", true);

    expect(at((await stored()).items, 1)).toMatchObject({ checked: true, checkedAt: NOW });
  });

  it("チェック済みの親のサブ項目を外すと、親も未チェックになる", async () => {
    await toggleItem(LIST, "w2", true);
    await toggleItem(LIST, "w2a", false);

    expect(at((await stored()).items, 1)).toMatchObject({ checked: false, checkedAt: null });
  });

  it("子を持つ項目を true にすると、未チェックの子だけを今の時刻でチェックし、チェック済みの子の checkedAt は変えない", async () => {
    await toggleItem(LIST, "w2", true);

    const parent = at((await stored()).items, 1);
    expect(parent.children.map((c) => [c.id, c.checked, c.checkedAt])).toEqual([
      ["w2a", true, "2026-11-02T00:00:00.000Z"],
      ["w2b", true, NOW],
      ["w2c", true, NOW],
    ]);
    expect(parent).toMatchObject({ checked: true, checkedAt: NOW });
  });

  it("子を持つ項目を false にすると、すべての子を外す", async () => {
    await toggleItem(LIST, "w2", false);

    const parent = at((await stored()).items, 1);
    expect(parent.children.map((c) => [c.checked, c.checkedAt])).toEqual([
      [false, null],
      [false, null],
      [false, null],
    ]);
    expect(parent).toMatchObject({ checked: false, checkedAt: null });
  });

  it("子を持つ項目は呼び出しの値どおりにそろえ、反転しない（同じ値を 2 回呼んでも同じ結果）", async () => {
    await toggleItem(LIST, "w2", true);
    await toggleItem(LIST, "w2", true);
    expect(at((await stored()).items, 1).children.every((c) => c.checked)).toBe(true);

    await toggleItem(LIST, "w2", false);
    await toggleItem(LIST, "w2", false);
    expect(at((await stored()).items, 1).children.some((c) => c.checked)).toBe(false);
  });

  it("ほかの項目とサブ項目は変えない", async () => {
    const before = await stored();
    await toggleItem(LIST, "w2b", true);

    const after = await stored();
    expect(after.items[0]).toEqual(before.items[0]);
    expect(after.items[2]).toEqual(before.items[2]);
  });

  it("存在しないサブ項目の id は ChecklistNotFoundError を投げ、何も書き込まない", async () => {
    const before = await stored();
    await expect(toggleItem(LIST, "w2z", true)).rejects.toBeInstanceOf(ChecklistNotFoundError);
    expect(await stored()).toEqual(before);
  });
});

describe("resetChecklist（データ設計書 4 章）", () => {
  it("サブ項目と親も含めてすべて未完了にし、親子関係と順序は変えない", async () => {
    await db.checklists.put(makeWithSubItems());
    await toggleItem(LIST, "w2", true);

    await resetChecklist(LIST);

    const list = await stored();
    expect(list.items.map((i) => [i.id, i.checked, i.checkedAt])).toEqual([
      ["w1", false, null],
      ["w2", false, null],
      ["w3", false, null],
    ]);
    expect(at(list.items, 1).children.map((c) => [c.id, c.checked, c.checkedAt])).toEqual([
      ["w2a", false, null],
      ["w2b", false, null],
      ["w2c", false, null],
    ]);
  });
});

describe("createChecklist / importChecklist / duplicateChecklist", () => {
  const ids = (list: { items: { id: string; children: { id: string }[] }[] }) =>
    list.items.flatMap((i) => [i.id, ...i.children.map((c) => c.id)]);

  it("createChecklist は親子関係と順序を保ち、サブ項目にも新しい id を振って未完了で保存する", async () => {
    const created = await createChecklist(
      makeChecklistInput({
        items: [
          item("荷造り", [sub(" 台所 "), sub("寝室", "dummy")]),
          item("鍵の返却", [], "dummy2"),
        ],
      }),
    );

    expect(created.items.map((i) => [i.title, i.children.map((c) => c.title)])).toEqual([
      ["荷造り", ["台所", "寝室"]],
      ["鍵の返却", []],
    ]);
    expect(at(created.items, 0).children[0]).toMatchObject({ checked: false, checkedAt: null });
    const allIds = ids(created);
    expect(new Set(allIds).size).toBe(4);
    expect(allIds).not.toContain("dummy");
    expect(allIds).not.toContain("dummy2");
    expect(await db.checklists.get(created.id)).toEqual(created);
  });

  it("importChecklist は書き出しファイルの親子関係と順序を保ち、サブ項目にも新しい id を振って未完了で取り込む", async () => {
    const imported = await importChecklist({
      format: "checklist-export",
      version: 2,
      exportedAt: "2026-11-01T00:00:00.000Z",
      checklist: {
        title: "旅行",
        description: "",
        tags: [],
        items: [
          {
            title: "パスポート",
            note: "",
            url: null,
            dueDate: null,
            children: [{ title: "期限を確認", note: "", url: null, dueDate: null }],
          },
          { title: "充電器", note: "", url: null, dueDate: null, children: [] },
        ],
      },
    });

    expect(imported.items.map((i) => [i.title, i.children.map((c) => c.title)])).toEqual([
      ["パスポート", ["期限を確認"]],
      ["充電器", []],
    ]);
    expect(new Set(ids(imported)).size).toBe(3);
    expect(at(at(imported.items, 0).children, 0)).toMatchObject({
      checked: false,
      checkedAt: null,
    });
  });

  it("duplicateChecklist は親子関係を保ち、すべてに新しい id を振ってチェック状態を引き継がない", async () => {
    await db.checklists.put(makeWithSubItems());

    const copy = await duplicateChecklist(LIST);

    expect(copy.items.map((i) => [i.title, i.children.map((c) => c.title)])).toEqual([
      ["転居届", []],
      ["荷造り", ["台所", "寝室", "書斎"]],
      ["鍵の返却", []],
    ]);
    const copyIds = ids(copy);
    expect(new Set(copyIds).size).toBe(6);
    for (const id of ids(makeWithSubItems())) expect(copyIds).not.toContain(id);
    expect(
      copy.items.flatMap((i) => [i, ...i.children]).every((i) => !i.checked && !i.checkedAt),
    ).toBe(true);
  });
});

describe("updateChecklist の項目マージ（データ設計書 4.1 節）", () => {
  beforeEach(async () => {
    await db.checklists.put(makeWithSubItems());
  });

  /** with-sub-items をそのまま入力にしたもの */
  const sameInput = () =>
    makeChecklistInput({
      title: "引っ越し準備",
      items: [
        item("転居届", [], "w1"),
        item("荷造り", [sub("台所", "w2a"), sub("寝室", "w2b"), sub("書斎", "w2c")], "w2"),
        item("鍵の返却", [], "w3"),
      ],
    });

  it("サブ項目は id で既存のチェック状態を引き継ぎ、内容は入力で置き換える", async () => {
    const input = sameInput();
    at(input.items, 1).children[0] = sub("台所の食器", "w2a");

    const updated = await updateChecklist(LIST, input);

    expect(at(updated.items, 1).children[0]).toMatchObject({
      id: "w2a",
      title: "台所の食器",
      checked: true,
      checkedAt: "2026-11-02T00:00:00.000Z",
    });
    expect(await stored()).toEqual(updated);
  });

  it("段を下げた項目（項目 → サブ項目）は同じ id で状態を引き継ぐ", async () => {
    const input = sameInput();
    // 転居届（チェック済み）を荷造りの下へ
    input.items = [
      item("荷造り", [sub("転居届", "w1"), ...at(input.items, 1).children], "w2"),
      at(input.items, 2),
    ];

    const updated = await updateChecklist(LIST, input);

    expect(updated.items.map((i) => i.id)).toEqual(["w2", "w3"]);
    expect(at(updated.items, 0).children[0]).toMatchObject({
      id: "w1",
      checked: true,
      checkedAt: "2026-11-01T00:00:00.000Z",
    });
  });

  it("段を上げた項目（サブ項目 → 項目）は同じ id で状態を引き継ぎ、children: [] になる", async () => {
    const input = sameInput();
    // 台所（チェック済み）を荷造りの後ろの項目へ
    input.items = [
      at(input.items, 0),
      item("荷造り", [sub("寝室", "w2b"), sub("書斎", "w2c")], "w2"),
      item("台所", [], "w2a"),
      at(input.items, 2),
    ];

    const updated = await updateChecklist(LIST, input);

    expect(at(updated.items, 2)).toEqual({
      id: "w2a",
      title: "台所",
      note: "",
      url: null,
      dueDate: null,
      checked: true,
      checkedAt: "2026-11-02T00:00:00.000Z",
      children: [],
    });
  });

  it("id のないサブ項目は新規に採番して未完了。入力にないサブ項目は消える", async () => {
    const input = sameInput();
    at(input.items, 1).children = [sub("台所", "w2a"), sub("玄関")];

    const updated = await updateChecklist(LIST, input);

    const children = at(updated.items, 1).children;
    expect(children.map((c) => c.title)).toEqual(["台所", "玄関"]);
    expect(at(children, 1).id).not.toMatch(/^w/);
    expect(children[1]).toMatchObject({ checked: false, checkedAt: null });
  });

  it("最後に親を決め直す: 未チェックの子を消して残りがすべてチェック済みなら、親はチェック済みになる", async () => {
    const input = sameInput();
    at(input.items, 1).children = [sub("台所", "w2a")];

    const updated = await updateChecklist(LIST, input);

    expect(at(updated.items, 1)).toMatchObject({
      checked: true,
      checkedAt: "2026-11-02T00:00:00.000Z",
    });
  });

  it("最後に親を決め直す: チェック済みの項目に未チェックの子を加えると、親は未チェックになる", async () => {
    const input = sameInput();
    input.items[0] = item("転居届", [sub("住民票")], "w1");

    const updated = await updateChecklist(LIST, input);

    expect(at(updated.items, 0)).toMatchObject({ checked: false, checkedAt: null });
  });

  it("子をすべて消した親は、その時点の状態を持ったまま通常の項目になる", async () => {
    await toggleItem(LIST, "w2", true);
    const input = sameInput();
    at(input.items, 1).children = [];

    const updated = await updateChecklist(LIST, input);

    expect(at(updated.items, 1)).toMatchObject({ checked: true, checkedAt: NOW, children: [] });
  });

  it("既存にない id のサブ項目は unknown_id（path はサブ項目の id）で拒否し、何も保存しない", async () => {
    const before = await stored();
    const input = sameInput();
    at(input.items, 1).children[2] = sub("書斎", "missing");

    const error = await updateChecklist(LIST, input).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ChecklistValidationError);
    expect((error as ChecklistValidationError).issues).toEqual([
      {
        path: ["items", 1, "children", 2, "id"],
        code: "unknown_id",
        message: "項目の識別子が不正です。画面を再読み込みしてください",
      },
    ]);
    expect(await stored()).toEqual(before);
  });

  it("項目とサブ項目をまたいで同じ id が 2 回現れたら、2 回目を unknown_id で拒否する", async () => {
    const before = await stored();
    const input = sameInput();
    at(input.items, 1).children.push(sub("転居届", "w1"));

    const error = await updateChecklist(LIST, input).catch((e: unknown) => e);

    expect((error as ChecklistValidationError).issues.map((i) => i.path)).toEqual([
      ["items", 1, "children", 3, "id"],
    ]);
    expect(await stored()).toEqual(before);
  });

  it("サブ項目どうしの重複も、2 回目を unknown_id で拒否する", async () => {
    const input = sameInput();
    at(input.items, 1).children.push(sub("台所", "w2a"));

    const error = await updateChecklist(LIST, input).catch((e: unknown) => e);

    expect((error as ChecklistValidationError).issues.map((i) => i.path)).toEqual([
      ["items", 1, "children", 3, "id"],
    ]);
  });

  it("サブ項目の検証エラーは path [items, i, children, j, 欄] で返す", async () => {
    const input = sameInput();
    at(input.items, 1).children[1] = { ...sub("寝室", "w2b"), url: "ftp://example.com" };

    const error = await updateChecklist(LIST, input).catch((e: unknown) => e);

    expect((error as ChecklistValidationError).issues).toEqual([
      {
        path: ["items", 1, "children", 1, "url"],
        code: "invalid_url",
        message: "http または https の URL を入力してください",
      },
    ]);
  });
});

describe("searchChecklists（データ設計書 4.3 節）", () => {
  it("サブ項目名でも当たる", async () => {
    await db.checklists.bulkPut([
      makeWithSubItems(),
      makeChecklist({ id: "other", items: [makeItem({ id: "o1", title: "台" })] }),
    ]);

    const found = await searchChecklists("書斎", []);

    expect(found.map((l) => l.id)).toEqual([LIST]);
  });

  it("サブ項目名と項目名にまたがる語の AND でも当たる", async () => {
    await db.checklists.put(
      makeChecklist({
        id: "list",
        items: [makeItem({ id: "p", title: "荷造り", children: [makeSubItem({ id: "c" })] })],
      }),
    );

    expect((await searchChecklists("荷造り サブ", [])).map((l) => l.id)).toEqual(["list"]);
  });
});
