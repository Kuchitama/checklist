/**
 * ドメインの型。制約と正規化の詳細はデータ設計書 1 章を参照。
 */

/** チェックリスト本体。IndexedDB には 1 リスト = 1 ドキュメントで保存する */
export type Checklist = {
  /** UUID v4。作成後は不変 */
  id: string;
  /** 1〜100 文字（コードポイント数） */
  title: string;
  /** 0〜1000 文字。空文字可 */
  description: string;
  /** 各 1〜30 文字。重複なし。最大 20 個 */
  tags: string[];
  /** 配列の順序 = 表示順。サブ項目を含めて最大 500 件 */
  items: ChecklistItem[];
  /** ISO 8601（UTC） */
  createdAt: string;
  /** ISO 8601（UTC）。すべての書き込みで更新する。ただし並び替え（position だけの変更）では更新しない */
  updatedAt: string;
  /** 一覧の並び順（小さいほど上）。整数（負も可）。リスト間で一意。連番でなくてよい（データ設計書 4.5 節。M7） */
  position: number;
};

export type ChecklistItem = {
  /** UUID v4。サブ項目を含めてリスト内で一意 */
  id: string;
  /** 1〜200 文字 */
  title: string;
  /** 0〜2000 文字。複数行可 */
  note: string;
  /** http(s) の絶対 URL。最大 2000 文字 */
  url: string | null;
  /** "YYYY-MM-DD"。暦として存在する日付 */
  dueDate: string | null;
  /** サブ項目を持つ項目（親）は、子から決まる（データ設計書 4.4 節） */
  checked: boolean;
  /** checked が false のとき必ず null。親は子の checkedAt の最大値 */
  checkedAt: string | null;
  /** サブ項目。配列の順序 = 表示順（データ設計書 1.3 節） */
  children: ChecklistSubItem[];
};

/** サブ項目。その下にサブ項目は持たない（階層は 1 段まで。要件 FR-11、データ設計書 1.3.1 節） */
export type ChecklistSubItem = Omit<ChecklistItem, "children">;

/** 編集画面と読み込みから渡される、保存前のリスト（データ設計書 1.4 節） */
export type ChecklistInput = {
  title: string;
  description: string;
  tags: string[];
  items: ChecklistItemInput[];
};

/** id を持つ項目は既存項目。持たない項目は新規項目 */
export type ChecklistItemInput = {
  id?: string;
  title: string;
  note: string;
  url: string | null;
  dueDate: string | null;
  children: ChecklistSubItemInput[];
};

/** サブ項目の入力。id は既存の項目・サブ項目の id（段を上げ下げしても同じ id。データ設計書 1.4 節） */
export type ChecklistSubItemInput = Omit<ChecklistItemInput, "children">;

/** 書き出しファイルの項目・サブ項目の内容（データ設計書 5.1 節） */
export type ExportSubItem = {
  title: string;
  note: string;
  url: string | null;
  dueDate: string | null;
};

/**
 * 書き出しファイル（仕様書 4 章、データ設計書 5.1 節）。チェック状態と id・時刻を含まない。
 * 書き出しは常に version 2。version 1 のファイルは読み込みで 2 に変換する（5.3 節）
 */
export type ExportFile = {
  format: "checklist-export";
  version: 2;
  /** ISO 8601（UTC） */
  exportedAt: string;
  checklist: {
    title: string;
    description: string;
    tags: string[];
    items: (ExportSubItem & { children: ExportSubItem[] })[];
  };
};

/** 成功か失敗かを値で返す（例外にしない）結果 */
export type Result<T, E> = { ok: true; file: T } | { ok: false; error: E };

/** 読み込みファイルが受け入れられない理由（データ設計書 5.3 節）。文言は画面設計書 6.2 節 */
export type ImportError =
  | { code: "INVALID_JSON" }
  | { code: "NOT_EXPORT_FILE" }
  | { code: "UNSUPPORTED_VERSION"; version: unknown }
  | { code: "VALIDATION"; issues: ValidationIssue[] };

export type ValidationIssue = {
  /** 例: ["title"], ["items", 3, "url"], ["items", 3, "children", 0, "title"] */
  path: (string | number)[];
  code:
    | "required"
    | "too_long"
    | "too_many"
    | "invalid_url"
    | "invalid_date"
    | "invalid_type"
    | "unknown_id";
  /** 画面にそのまま出す日本語 */
  message: string;
};
