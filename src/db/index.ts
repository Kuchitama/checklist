import Dexie, { type EntityTable } from "dexie";
import type { Checklist } from "../domain/types";

/**
 * IndexedDB（Dexie）の定義。データ設計書 3 章。
 * スキーマを変えるときは version(n + 1) を追加し、過去の version 宣言は残す。
 */
export const db = new Dexie("checklist") as Dexie & {
  checklists: EntityTable<Checklist, "id">;
};

db.version(1).stores({
  checklists: "id, updatedAt, *tags",
});

// v2: サブ項目（M6）。インデックスは変えない。既存の各項目に children: [] を補う。
// 利用者の操作ではないので updatedAt は変えない（一覧の並びを動かさない。データ設計書 3.1 節）
db.version(2)
  .stores({ checklists: "id, updatedAt, *tags" })
  .upgrade((tx) =>
    tx
      .table("checklists")
      .toCollection()
      .modify((list: { items: { children?: unknown[] }[] }) => {
        for (const item of list.items) item.children ??= [];
      }),
  );

// v3: 一覧の並び替え（M7）。position にインデックスを張り、既存のリストに今の並び（updatedAt の降順）のまま 0, 1, 2, … を振る。
// 更新した直後に一覧の並びが変わって見えないようにするため。updatedAt は変えない（データ設計書 3.1 節）
db.version(3)
  .stores({ checklists: "id, updatedAt, position, *tags" })
  .upgrade(async (tx) => {
    const table = tx.table("checklists");
    const lists: { id: string }[] = await table.orderBy("updatedAt").reverse().toArray();
    await Promise.all(lists.map((list, index) => table.update(list.id, { position: index })));
  });
