/**
 * DB のマイグレーション（データ設計書 3.1 節、3.3 節）。旧バージョンの固定データを投入し、最新バージョンで開いて確かめる
 */
import Dexie from "dexie";
import { afterEach, describe, expect, it } from "vitest";
import v1 from "@/test/fixtures/db-v1.json";
import { db } from "./index";

afterEach(async () => {
  db.close();
  await Dexie.delete("checklist");
});

describe("version 1 → 2（サブ項目。M6）", () => {
  it("既存の各項目に children: [] を補い、ほかの値（updatedAt を含む）は変えない", async () => {
    // アプリの db を閉じ、同じ名前の DB を version 1 の宣言で作ってデータを入れる
    db.close();
    await Dexie.delete("checklist");
    const old = new Dexie("checklist");
    old.version(1).stores({ checklists: "id, updatedAt, *tags" });
    await old.table("checklists").bulkAdd(v1.checklists);
    old.close();

    await db.open();

    expect(db.verno).toBe(2);
    const lists = await db.checklists.orderBy("id").toArray();
    expect(lists).toEqual(
      v1.checklists.map((list) => ({
        ...list,
        items: list.items.map((item) => ({ ...item, children: [] })),
      })),
    );
  });
});
