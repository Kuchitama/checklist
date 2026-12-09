/**
 * DB のマイグレーション（データ設計書 3.1 節、3.3 節）。旧バージョンの固定データを投入し、最新バージョンで開いて確かめる
 */
import Dexie from "dexie";
import { afterEach, describe, expect, it } from "vitest";
import v1 from "@/test/fixtures/db-v1.json";
import v2 from "@/test/fixtures/db-v2.json";
import { db } from "./index";

afterEach(async () => {
  db.close();
  await Dexie.delete("checklist");
});

/** アプリの db を閉じ、同じ名前の DB を旧バージョンの宣言で作ってデータを入れる */
async function seed(version: number, schema: string, checklists: unknown[]): Promise<void> {
  db.close();
  await Dexie.delete("checklist");
  const old = new Dexie("checklist");
  old.version(version).stores({ checklists: schema });
  await old.table("checklists").bulkAdd(checklists);
  old.close();
}

describe("version 1 → 3（サブ項目。M6 と、並び順。M7）", () => {
  it("既存の各項目に children: [] を補い、updatedAt の降順で position を振り、ほかの値（updatedAt を含む）は変えない", async () => {
    await seed(1, "id, updatedAt, *tags", v1.checklists);

    await db.open();

    expect(db.verno).toBe(3);
    const lists = await db.checklists.orderBy("id").toArray();
    // db-v1.json は 1111… の updatedAt が 3333… より新しい
    expect(lists).toEqual(
      v1.checklists.map((list, index) => ({
        ...list,
        items: list.items.map((item) => ({ ...item, children: [] })),
        position: index,
      })),
    );
  });
});

describe("version 2 → 3（並び順。M7）", () => {
  it("今の一覧の並び（updatedAt の降順）のまま 0, 1, 2 を振り、ほかの値（updatedAt を含む）は変えない", async () => {
    await seed(2, "id, updatedAt, *tags", v2.checklists);

    await db.open();

    expect(db.verno).toBe(3);
    const lists = await db.checklists.orderBy("id").toArray();
    // updatedAt の降順は 2222…（11/20）→ 3333…（11/05）→ 1111…（11/02）。配列の順とは異なる
    const expected = { "2222": 0, "3333": 1, "1111": 2 } as Record<string, number>;
    expect(lists).toEqual(
      v2.checklists.map((list) => ({ ...list, position: expected[list.id.slice(0, 4)] })),
    );
    // position のインデックスで並べられる
    expect((await db.checklists.orderBy("position").toArray()).map((c) => c.title)).toEqual([
      "引っ越し準備",
      "朝のルーティン",
      "旅行の持ち物",
    ]);
  });

  it("リストが 0 件でも開ける", async () => {
    await seed(2, "id, updatedAt, *tags", []);

    await db.open();

    expect(db.verno).toBe(3);
    expect(await db.checklists.count()).toBe(0);
  });
});
