/**
 * 一覧の並び順（要件 FR-08、データ設計書 4.5 節。M7）
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { makeChecklist, makeChecklistInput, makeItem } from "@/test/fixtures";
import valid from "@/test/fixtures/export-valid.json?raw";
import {
  createChecklist,
  duplicateChecklist,
  exportChecklist,
  importChecklist,
  listChecklists,
  moveChecklist,
  resetChecklist,
  searchChecklists,
  toggleItem,
  updateChecklist,
} from "./checklists";
import { ChecklistNotFoundError } from "./errors";
import { parseImportFile } from "./import";

const BEFORE = "2026-10-01T00:00:00.000Z";
const NOW = "2026-12-06T01:02:03.004Z";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await db.checklists.clear();
});

/** position と id だけを並べる */
const order = async () => (await listChecklists()).map((c) => [c.id, c.position]);
const ids = async () => (await listChecklists()).map((c) => c.id);

/** a, b, c, d を position 0, 1, 2, 3 で置く。updatedAt は並びと逆にしておく（position で並ぶことを確かめるため） */
const seedFour = () =>
  db.checklists.bulkPut([
    makeChecklist({ id: "a", title: "朝のルーティン", position: 0, updatedAt: BEFORE }),
    makeChecklist({
      id: "b",
      title: "リリース手順",
      position: 1,
      updatedAt: "2026-10-02T00:00:00.000Z",
    }),
    makeChecklist({
      id: "c",
      title: "旅行の持ち物",
      position: 2,
      updatedAt: "2026-10-03T00:00:00.000Z",
    }),
    makeChecklist({
      id: "d",
      title: "引っ越し準備",
      position: 3,
      updatedAt: "2026-10-04T00:00:00.000Z",
    }),
  ]);

describe("listChecklists / searchChecklists の順", () => {
  it("position の昇順で返す（updatedAt の順ではない）。負の値や飛び番も昇順で並ぶ", async () => {
    await db.checklists.bulkPut([
      makeChecklist({ id: "a", position: 5, updatedAt: "2026-10-03T00:00:00.000Z" }),
      makeChecklist({ id: "b", position: -2, updatedAt: "2026-10-01T00:00:00.000Z" }),
      makeChecklist({ id: "c", position: 0, updatedAt: "2026-10-02T00:00:00.000Z" }),
    ]);

    expect(await ids()).toEqual(["b", "c", "a"]);
  });

  it("position が同じなら updatedAt の降順、それも同じなら id の昇順で決める（壊れたデータでも順が揺れない）", async () => {
    await db.checklists.bulkPut([
      makeChecklist({ id: "z", position: 1, updatedAt: BEFORE }),
      makeChecklist({ id: "y", position: 1, updatedAt: "2026-10-05T00:00:00.000Z" }),
      makeChecklist({ id: "c", position: 1, updatedAt: BEFORE }),
      makeChecklist({ id: "first", position: 0, updatedAt: BEFORE }),
    ]);

    expect(await ids()).toEqual(["first", "y", "c", "z"]);
  });

  it("検索・絞り込みの結果も position の昇順で返す", async () => {
    await db.checklists.bulkPut([
      makeChecklist({
        id: "a",
        title: "家の掃除",
        tags: ["家"],
        position: 2,
        updatedAt: "2026-10-09T00:00:00.000Z",
      }),
      makeChecklist({ id: "b", title: "仕事の段取り", tags: ["仕事"], position: 0 }),
      makeChecklist({ id: "c", title: "家計簿", tags: ["家"], position: 1, updatedAt: BEFORE }),
    ]);

    expect((await searchChecklists("家", [])).map((c) => c.id)).toEqual(["c", "a"]);
    expect((await searchChecklists("", ["家"])).map((c) => c.id)).toEqual(["c", "a"]);
    expect((await searchChecklists("", [])).map((c) => c.id)).toEqual(["b", "c", "a"]);
  });
});

describe("新しいリストは先頭に置く（新規作成・複製・読み込み）", () => {
  it("リストが 0 件なら新規作成の position は 0", async () => {
    const created = await createChecklist(makeChecklistInput({ title: "最初のリスト" }));

    expect(created.position).toBe(0);
    expect(await db.checklists.get(created.id)).toEqual(created);
  });

  it("新規作成は最小値 − 1 を振り、ほかのリストは書き換えない", async () => {
    await db.checklists.bulkPut([
      makeChecklist({ id: "a", position: 3 }),
      makeChecklist({ id: "b", position: -1 }),
    ]);
    const others = await db.checklists.bulkGet(["a", "b"]);

    const created = await createChecklist(makeChecklistInput({ title: "新しいリスト" }));

    expect(created.position).toBe(-2);
    expect(await ids()).toEqual([created.id, "b", "a"]);
    expect(await db.checklists.bulkGet(["a", "b"])).toEqual(others);
  });

  it("続けて作ると、後に作ったものほど上に来て、position は重ならない", async () => {
    const first = await createChecklist(makeChecklistInput({ title: "1 つ目" }));
    const second = await createChecklist(makeChecklistInput({ title: "2 つ目" }));
    // 並行に作っても、同じトランザクションで最小値を読むので重ならない
    const [third, fourth] = await Promise.all([
      createChecklist(makeChecklistInput({ title: "3 つ目" })),
      createChecklist(makeChecklistInput({ title: "4 つ目" })),
    ]);

    const positions = [first, second, third, fourth].map((c) => c.position);
    expect(new Set(positions).size).toBe(4);
    expect((await ids()).slice(2)).toEqual([second.id, first.id]);
  });

  it("複製は元のリストの位置にかかわらず先頭に置き、元のリストは変えない", async () => {
    await seedFour();
    const source = await db.checklists.get("c");

    const copy = await duplicateChecklist("c");

    expect(copy.position).toBe(-1);
    expect(await ids()).toEqual([copy.id, "a", "b", "c", "d"]);
    expect(await db.checklists.get("c")).toEqual(source);
  });

  it("読み込みは先頭に置く", async () => {
    await seedFour();
    const parsed = parseImportFile(valid);
    if (!parsed.ok) throw new Error("fixture が不正");

    const imported = await importChecklist(parsed.file);

    expect(imported.position).toBe(-1);
    expect((await ids())[0]).toBe(imported.id);
  });
});

describe("moveChecklist（データ設計書 4.5 節）", () => {
  it("下へ動かすと並びが変わり、0 から振り直す。updatedAt は変えない", async () => {
    await seedFour();

    await moveChecklist("a", 2);

    expect(await order()).toEqual([
      ["b", 0],
      ["c", 1],
      ["a", 2],
      ["d", 3],
    ]);
    expect((await db.checklists.get("a"))?.updatedAt).toBe(BEFORE);
  });

  it("上へ動かす", async () => {
    await seedFour();

    await moveChecklist("d", 1);

    expect(await ids()).toEqual(["a", "d", "b", "c"]);
  });

  it("先頭へ、末尾へ動かせる", async () => {
    await seedFour();

    await moveChecklist("c", 0);
    expect(await ids()).toEqual(["c", "a", "b", "d"]);

    await moveChecklist("c", 3);
    expect(await ids()).toEqual(["a", "b", "d", "c"]);
  });

  it("範囲外の toIndex は端に置き、整数でなければ切り捨てる", async () => {
    await seedFour();

    await moveChecklist("a", 99);
    expect(await ids()).toEqual(["b", "c", "d", "a"]);

    await moveChecklist("a", -5);
    expect(await ids()).toEqual(["a", "b", "c", "d"]);

    await moveChecklist("a", 2.9);
    expect(await ids()).toEqual(["b", "c", "a", "d"]);
  });

  it("連番でない値（新しいリストの負の値、削除の飛び番）を振り直す", async () => {
    await db.checklists.bulkPut([
      makeChecklist({ id: "new", position: -1 }),
      makeChecklist({ id: "a", position: 0 }),
      makeChecklist({ id: "c", position: 2 }),
      makeChecklist({ id: "e", position: 4 }),
    ]);

    await moveChecklist("e", 1);

    expect(await order()).toEqual([
      ["new", 0],
      ["e", 1],
      ["a", 2],
      ["c", 3],
    ]);
  });

  it("値が変わるリストだけを書き込み、ほかの欄（updatedAt、項目）は変えない", async () => {
    await seedFour();
    await db.checklists.update("b", {
      items: [makeItem({ id: "b1", title: "CI を確認", checked: true, checkedAt: BEFORE })],
    });
    const before = await db.checklists.bulkGet(["a", "b", "c", "d"]);
    const put = vi.spyOn(db.checklists, "bulkPut");
    const update = vi.spyOn(db.checklists, "update");

    // a, b, c, d → a, c, b, d。b と c だけが変わる
    await moveChecklist("c", 1);

    const written = [
      ...put.mock.calls.flatMap(([docs]) => docs.map((doc) => doc.id)),
      ...update.mock.calls.map(([key]) => key),
    ];
    expect(written.sort()).toEqual(["b", "c"]);
    const after = await db.checklists.bulkGet(["a", "b", "c", "d"]);
    expect(after).toEqual([
      before[0],
      { ...before[1], position: 2 },
      { ...before[2], position: 1 },
      before[3],
    ]);
  });

  it("今の位置と同じ toIndex なら何も書かない", async () => {
    await seedFour();
    const put = vi.spyOn(db.checklists, "bulkPut");
    const update = vi.spyOn(db.checklists, "update");

    await moveChecklist("b", 1);

    expect(put).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(await order()).toEqual([
      ["a", 0],
      ["b", 1],
      ["c", 2],
      ["d", 3],
    ]);
  });

  it("連番でない値でも、今の位置と同じ toIndex なら振り直さず何も書かない", async () => {
    await db.checklists.bulkPut([
      makeChecklist({ id: "new", position: -1 }),
      makeChecklist({ id: "a", position: 0 }),
      makeChecklist({ id: "c", position: 2 }),
    ]);
    const update = vi.spyOn(db.checklists, "update");

    await moveChecklist("c", 2);
    await moveChecklist("c", 7); // 末尾に丸められて今の位置と同じ

    expect(update).not.toHaveBeenCalled();
    expect(await order()).toEqual([
      ["new", -1],
      ["a", 0],
      ["c", 2],
    ]);
  });

  it("存在しないリストは ChecklistNotFoundError を投げ、何も書かない", async () => {
    await seedFour();
    const before = await listChecklists();

    await expect(moveChecklist("missing", 0)).rejects.toBeInstanceOf(ChecklistNotFoundError);

    expect(await listChecklists()).toEqual(before);
  });

  it("続けて呼ぶと（待たずに）、呼んだ順に実行され、最後の操作の並びになる", async () => {
    await seedFour();

    // 楽観更新の連打（画面設計書 5.5 節）。表示上 a を下へ 2 回、続けて d を先頭へ
    await Promise.all([moveChecklist("a", 1), moveChecklist("a", 2), moveChecklist("d", 0)]);

    expect(await order()).toEqual([
      ["d", 0],
      ["b", 1],
      ["c", 2],
      ["a", 3],
    ]);
  });

  it("DB への書き込み失敗は呼び出し元へ伝え、並びを変えない", async () => {
    await seedFour();
    vi.spyOn(db.checklists, "bulkPut").mockRejectedValue(new Error("QuotaExceededError"));
    vi.spyOn(db.checklists, "update").mockRejectedValue(new Error("QuotaExceededError"));

    await expect(moveChecklist("a", 3)).rejects.toThrow("QuotaExceededError");

    vi.restoreAllMocks();
    expect(await ids()).toEqual(["a", "b", "c", "d"]);
  });
});

/**
 * position を持たないリスト（M7 より前の版のタブが、v3 への移行の後に作ったもの）。
 * Dexie 4 は宣言より新しい版の DB も開くので、前の版のタブは移行の後も position なしで書き込める（Issue #118）
 */
const withoutPosition = (overrides: Parameters<typeof makeChecklist>[0]) => {
  const { position: _, ...list } = makeChecklist(overrides);
  return list as unknown as ReturnType<typeof makeChecklist>;
};

describe("position を持たないリストも一覧に出す（Issue #118）", () => {
  const seedMixed = () =>
    db.checklists.bulkPut([
      makeChecklist({ id: "a", title: "朝のルーティン", position: 0, updatedAt: BEFORE }),
      makeChecklist({ id: "b", title: "リリース手順", position: 1, updatedAt: BEFORE }),
      withoutPosition({ id: "x", title: "旅行の持ち物", updatedAt: "2026-10-03T00:00:00.000Z" }),
      withoutPosition({ id: "y", title: "引っ越し準備", updatedAt: "2026-10-04T00:00:00.000Z" }),
    ]);

  it("listChecklists は position のないリストも返し、先頭に updatedAt の降順で置く", async () => {
    await seedMixed();
    expect(await ids()).toEqual(["y", "x", "a", "b"]);
  });

  it("searchChecklists も position のないリストを返す", async () => {
    await seedMixed();
    expect((await searchChecklists("旅行", [])).map((c) => c.id)).toEqual(["x"]);
    expect((await searchChecklists("", [])).map((c) => c.id)).toEqual(["y", "x", "a", "b"]);
  });

  it("新規作成は position のないリストより上に置き、position のないリストには今の並びのまま値を振る", async () => {
    await seedMixed();
    const created = await createChecklist(makeChecklistInput({ title: "新しいリスト" }));

    expect(await ids()).toEqual([created.id, "y", "x", "a", "b"]);
    const stored = await db.checklists.orderBy("position").toArray();
    expect(stored.map((c) => c.id)).toEqual([created.id, "y", "x", "a", "b"]);
    // position を振ったリストもほかの欄は変えない
    expect((await db.checklists.get("y"))?.updatedAt).toBe("2026-10-04T00:00:00.000Z");
    // 値を持っていたリストは書き換えない
    expect((await db.checklists.get("a"))?.position).toBe(0);
  });

  it("position のないリストだけのときも、新規作成を先頭に置く", async () => {
    await db.checklists.put(withoutPosition({ id: "x", updatedAt: BEFORE }));
    const created = await createChecklist(makeChecklistInput({ title: "新しいリスト" }));

    expect(await ids()).toEqual([created.id, "x"]);
    expect((await db.checklists.orderBy("position").toArray()).map((c) => c.id)).toEqual([
      created.id,
      "x",
    ]);
  });

  it("moveChecklist で position のないリストも動かせ、全件に値が振られる", async () => {
    await seedMixed();
    await moveChecklist("y", 3);

    expect(await ids()).toEqual(["x", "a", "b", "y"]);
    expect((await db.checklists.orderBy("position").toArray()).map((c) => c.id)).toEqual([
      "x",
      "a",
      "b",
      "y",
    ]);
  });
});

describe("ほかの操作は position を変えない", () => {
  beforeEach(async () => {
    await seedFour();
    await db.checklists.update("b", {
      items: [makeItem({ id: "b1", title: "CI を確認" })],
    });
  });

  it("編集の保存（updateChecklist）", async () => {
    await updateChecklist(
      "b",
      makeChecklistInput({
        title: "リリース手順（改）",
        items: [{ id: "b1", title: "CI を確認", note: "", url: null, dueDate: null, children: [] }],
      }),
    );

    expect((await db.checklists.get("b"))?.position).toBe(1);
    expect(await ids()).toEqual(["a", "b", "c", "d"]);
  });

  it("チェック（toggleItem）とリセット（resetChecklist）", async () => {
    await toggleItem("b", "b1", true);
    expect((await db.checklists.get("b"))?.position).toBe(1);

    await resetChecklist("b");
    expect((await db.checklists.get("b"))?.position).toBe(1);

    expect(await ids()).toEqual(["a", "b", "c", "d"]);
  });
});

describe("書き出しは position を含めない（仕様書 4.2 節）", () => {
  it("exportChecklist の checklist にも最上位にも position がない", async () => {
    await seedFour();

    const file = await exportChecklist("c");

    expect(JSON.stringify(file)).not.toContain("position");
  });
});
