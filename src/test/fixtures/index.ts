import type { Checklist, ChecklistInput, ChecklistItem, ChecklistSubItem } from "@/domain/types";

/** テスト用のリストを作る。内容は架空（CLAUDE.md 10 章） */
export function makeChecklist(overrides: Partial<Checklist> & Pick<Checklist, "id">): Checklist {
  return {
    title: "テスト用リスト",
    description: "",
    tags: [],
    items: [],
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    // 一覧の並び。同じ値なら updatedAt の降順（データ設計書 4.5 節）。並びを確かめるテストは明示する
    position: 0,
    ...overrides,
  };
}

/** テスト用の項目を作る */
export function makeItem(
  overrides: Partial<ChecklistItem> & Pick<ChecklistItem, "id">,
): ChecklistItem {
  return {
    title: "テスト用項目",
    note: "",
    url: null,
    dueDate: null,
    checked: false,
    checkedAt: null,
    children: [],
    ...overrides,
  };
}

/** テスト用のサブ項目を作る */
export function makeSubItem(
  overrides: Partial<ChecklistSubItem> & Pick<ChecklistSubItem, "id">,
): ChecklistSubItem {
  return {
    title: "テスト用サブ項目",
    note: "",
    url: null,
    dueDate: null,
    checked: false,
    checkedAt: null,
    ...overrides,
  };
}

/**
 * サブ項目を持つリスト（データ設計書 7 章 with-sub-items）。項目 3 件で、2 件目がサブ項目 3 件を持ち、うち 1 件チェック済み。
 * 1 件目はチェック済み、3 件目は未チェックで、どちらも子なし。進捗は 2 / 5（子を持つ項目自身は数えない）
 */
export function makeWithSubItems(id = "with-sub-items"): Checklist {
  return makeChecklist({
    id,
    title: "引っ越し準備",
    items: [
      makeItem({ id: "w1", title: "転居届", checked: true, checkedAt: "2026-11-01T00:00:00.000Z" }),
      makeItem({
        id: "w2",
        title: "荷造り",
        children: [
          makeSubItem({
            id: "w2a",
            title: "台所",
            checked: true,
            checkedAt: "2026-11-02T00:00:00.000Z",
          }),
          makeSubItem({ id: "w2b", title: "寝室" }),
          makeSubItem({ id: "w2c", title: "書斎" }),
        ],
      }),
      makeItem({ id: "w3", title: "鍵の返却" }),
    ],
  });
}

/** テスト用の入力を作る（データ設計書 1.4 節） */
export function makeChecklistInput(overrides: Partial<ChecklistInput> = {}): ChecklistInput {
  return {
    title: "テスト用リスト",
    description: "",
    tags: [],
    items: [],
    ...overrides,
  };
}

/** 文字列 s を n 回繰り返す */
export function repeat(s: string, n: number): string {
  return s.repeat(n);
}

/**
 * 絵文字と結合文字を含むタイトル（データ設計書 7 章 emoji-title）。
 * UTF-16 の長さ（12）がコードポイント数（8）より長い。
 */
export const EMOJI_TITLE = "🎉👨\u200d👩\u200d👧か\u3099";

/** すべてのフィールドが上限ちょうどの入力（データ設計書 7 章 boundary-max） */
export function makeBoundaryMaxInput(): ChecklistInput {
  return {
    title: repeat("あ", 100),
    description: repeat("あ", 1000),
    tags: Array.from({ length: 20 }, (_, i) => `${String(i).padStart(2, "0")}${repeat("あ", 28)}`),
    items: Array.from({ length: 500 }, () => ({
      title: repeat("あ", 200),
      note: repeat("あ", 2000),
      url: `https://example.com/${repeat("a", 2000 - 20)}`,
      dueDate: "2026-12-31",
      children: [],
    })),
  };
}
