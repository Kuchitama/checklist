# データ設計書

- 作成日: 2026-10-22
- ステータス: 確定（2026-10-25 レビュー完了）
- 改訂: 2026-12-02 サブ項目（1 章、3 章、4 章、5 章、7 章。M6）。2026-12-03 5.3 節の手順 4（`upgradeV1`）、5.3.1 節の `children` の欄名と表示（Issue #88）。2026-12-06 一覧の並び替え（1.2 節、3 章、4 章、新設 4.5 節、7 章。M7）。2026-12-11 `position` を持たないリストの扱い（3 章、4.5 節。Issue #118）
- 関連文書: [要件定義書](../requirements.md)、[仕様書](../spec.md)（3 章、4 章、6 章）、[画面設計書](./screens.md)

本書は仕様書 3 章（データモデル）、4 章（書き出し・読み込み）、6 章（ドメイン層 API）を、実装者がそのままコードに落とせる粒度まで確定する。仕様書と食い違う記述があれば仕様書を直してから本書を直す。

## 1. エンティティ定義

### 1.1 文字数の数え方

文字数はすべて **コードポイント数**（`Array.from(value).length`）で数える。絵文字や結合文字を含むタイトルが UTF-16 の長さで不当に拒否されないようにするため。前後の空白を除去（`trim`）した後に数える。

### 1.2 Checklist

| フィールド | 型 | 必須 | 既定値 | 制約 | 正規化 |
| --- | --- | --- | --- | --- | --- |
| `id` | `string` | 必須 | `crypto.randomUUID()` | UUID v4。作成後は不変 | なし |
| `title` | `string` | 必須 | なし | 1〜100 文字 | `trim`。改行（`\r\n`、`\n`、`\r`）は半角スペース 1 個に置換 |
| `description` | `string` | 必須（空文字可） | `""` | 0〜1000 文字 | `trim`。`\r\n` と `\r` は `\n` に統一 |
| `tags` | `string[]` | 必須 | `[]` | 各要素 1〜30 文字。最大 20 個。重複なし | 各要素を `trim` し、空文字を除き、完全一致で重複を除く。入力順を保つ |
| `items` | `ChecklistItem[]` | 必須 | `[]` | 項目とサブ項目を合わせて最大 500 件。`id` はサブ項目を含めてリスト内で一意 | 配列順をそのまま表示順とする |
| `createdAt` | `string` | 必須 | 作成時刻 | ISO 8601、UTC、ミリ秒あり（`new Date().toISOString()`） | なし |
| `updatedAt` | `string` | 必須 | 作成時刻 | 同上。`createdAt` 以上 | すべての書き込みで現在時刻に更新。並び替え（`moveChecklist`）では変えない |
| `position` | `number` | 必須 | 作成時点の最小値 − 1（リストが 0 件なら 0） | 整数（負も可）。リスト間で一意。連番でなくてよい | なし。値の振り方は 4.5 節 |

項目数の上限 500 件は、性能要件 NFR-05（1 リスト 300 項目）に余裕を持たせた値。サブ項目も 1 件として数える（描画と保存の量はサブ項目でも変わらないため）。

### 1.3 ChecklistItem

| フィールド | 型 | 必須 | 既定値 | 制約 | 正規化 |
| --- | --- | --- | --- | --- | --- |
| `id` | `string` | 必須 | `crypto.randomUUID()` | UUID v4。リスト内で一意。作成後は不変 | なし |
| `title` | `string` | 必須 | なし | 1〜200 文字 | `trim`。改行は半角スペース 1 個に置換 |
| `note` | `string` | 必須（空文字可） | `""` | 0〜2000 文字 | `trim`。`\r\n` と `\r` は `\n` に統一 |
| `url` | `string \| null` | 必須 | `null` | `null` または `http:` / `https:` で始まる絶対 URL。最大 2000 文字 | `trim`。空文字は `null` に変換。`new URL()` で解析できなければ不正 |
| `dueDate` | `string \| null` | 必須 | `null` | `null` または `YYYY-MM-DD`。暦として存在する日付（2 月 30 日などは不正） | 空文字は `null` に変換 |
| `checked` | `boolean` | 必須 | `false` | なし | なし |
| `checkedAt` | `string \| null` | 必須 | `null` | `checked === false` のとき必ず `null`。`checked === true` のとき必ず ISO 8601 | `checked` の変更時に合わせて更新 |
| `children` | `ChecklistSubItem[]` | 必須 | `[]` | サブ項目。配列順が表示順 | なし |

`children` が空でない項目（以下「親」）の `checked` と `checkedAt` は、子から決まる（4.4 節）。

### 1.3.1 ChecklistSubItem

`ChecklistItem` から `children` を除いたもの（`Omit<ChecklistItem, "children">`）。各フィールドの制約と正規化は 1.3 節と同じ。サブ項目は `children` を持たない（階層は 1 段まで。要件 FR-11）。

### 1.4 入力型

```ts
/** 編集画面と読み込みから渡される、保存前のリスト */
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

/** サブ項目の入力。id の意味は項目と同じ（既存の項目・サブ項目の id。段を上げ下げしても同じ id を渡す） */
export type ChecklistSubItemInput = Omit<ChecklistItemInput, "children">;
```

`checked` と `checkedAt` は入力型に含めない。編集画面は項目の定義だけを変え、チェック状態は `updateChecklist` が既存項目から引き継ぐ（4 章）。

### 1.5 正規化と検証の順序

`normalizeChecklistInput(input)` → `validateChecklistInput(normalized)` の順に必ず通す。正規化で消える違反（前後空白だけのタグなど）はエラーにしない。検証エラーは次の型で返す。

```ts
export type ValidationIssue = {
  path: (string | number)[]; // 例: ["title"], ["items", 3, "url"], ["items", 3, "children", 0, "title"]
  code: "required" | "too_long" | "too_many" | "invalid_url" | "invalid_date" | "invalid_type" | "unknown_id";
  message: string;           // 画面にそのまま出す日本語
};
```

文言は画面設計書 6 章の一覧に従う。

## 2. 時刻と日付の扱い

| 値 | 保存形式 | タイムゾーン | 表示 |
| --- | --- | --- | --- |
| `createdAt` / `updatedAt` / `checkedAt` / `exportedAt` | ISO 8601 UTC（`2026-10-22T00:30:00.000Z`） | UTC | 端末のローカル時刻に変換し `M/D HH:mm`（例 `10/18 09:30`）。年が今年でなければ `YYYY/M/D HH:mm` |
| `dueDate` | `YYYY-MM-DD` | タイムゾーンを持たない暦日 | `M/D`（例 `10/18`）。年が今年でなければ `YYYY/M/D` |

- 「今日」は端末のローカル日付（`new Date()` の年月日）で求める。`dueDate` との比較は文字列比較ではなく、年月日を数値にして比べる。
- 期限の状態: `dueDate < 今日` かつ未チェック → `overdue`。`dueDate === 今日` かつ未チェック → `today`。それ以外 → `normal`。チェック済みは期限の状態を表示しない。
- 一覧の「最終更新」は `updatedAt` を相対表現にせず、上記の絶対表記で出す。相対表現は端末の時刻ずれで誤解を招くため。

## 3. IndexedDB 設計（Dexie）

### 3.0 IndexedDB とは

ブラウザに標準で組み込まれている、JavaScript から使えるローカルデータベース。本アプリが IndexedDB を選ぶ理由と性質は次のとおり。

| 観点 | 内容 |
| --- | --- |
| 置き場所 | 端末のブラウザの中。サーバーに送られず、オリジン（`https://<host>` と GitHub Pages のパス）ごとに分離される。他のサイトからは読めない |
| 形 | リレーショナルではなく、キーと JavaScript オブジェクトを対にして保存するキーバリュー型。テーブルに相当する「オブジェクトストア」に、`{ id, title, items: [...] }` のような入れ子のオブジェクトをそのまま入れられる。SQL はなく、主キーとインデックスで検索する |
| 容量 | `localStorage`（通常 5 MB 程度、文字列のみ）と違い、数百 MB 以上を扱える。本アプリの想定（リスト 200 件 × 項目 300 件）は余裕で収まる |
| 非同期 | すべての操作が非同期（Promise）で、UI を止めない |
| トランザクション | 読み書きをトランザクションで囲め、複数の更新を原子的に行える（3.2 節で利用） |
| バージョン | DB 自体にバージョン番号があり、スキーマ変更時に `upgrade` 処理を挟める（3.3 節で利用） |
| 寿命 | ブラウザのサイトデータ削除、プライベートブラウジングの終了で消える。ユーザーの明示的な書き出しが唯一のバックアップ（要件 7 章の前提） |
| 対応 | iOS Safari、Android Chrome、PC の主要ブラウザすべてで使える |

素の IndexedDB API はイベントベースで記述量が多いため、本アプリでは薄いラッパである Dexie を通して使う。Dexie は Promise ベースの API、スキーマ宣言、`useLiveQuery` による React への自動反映を提供する。

### 3.1 データベース

| 項目 | 値 |
| --- | --- |
| DB 名 | `checklist` |
| 現在のバージョン | 3（M6 でサブ項目、M7 で並び順を追加） |
| テーブル | `checklists` |

```ts
import Dexie, { type EntityTable } from "dexie";

export const db = new Dexie("checklist") as Dexie & {
  checklists: EntityTable<Checklist, "id">;
};

db.version(1).stores({
  checklists: "id, updatedAt, *tags",
});

// v2: サブ項目（M6）。インデックスは変えない。既存の各項目に children: [] を補う
db.version(2)
  .stores({ checklists: "id, updatedAt, *tags" })
  .upgrade((tx) =>
    tx
      .table("checklists")
      .toCollection()
      .modify((list) => {
        for (const item of list.items) item.children ??= [];
      }),
  );

// v3: 一覧の並び替え（M7）。position にインデックスを張り、既存のリストに今の並び（updatedAt の降順）のまま 0, 1, 2, … を振る
db.version(3)
  .stores({ checklists: "id, updatedAt, position, *tags" })
  .upgrade(async (tx) => {
    const table = tx.table("checklists");
    const lists = await table.orderBy("updatedAt").reverse().toArray();
    await Promise.all(lists.map((list, index) => table.update(list.id, { position: index })));
  });
```

`upgrade` では `updatedAt` を変えない（利用者の操作ではないため）。v3 の `upgrade` で振る順は、M6 までの一覧の並び（`updatedAt` の降順）と同じにし、更新した直後に並びが変わって見えないようにする。

| インデックス | 用途 |
| --- | --- |
| `id`（主キー） | 取得、更新、削除 |
| `updatedAt` | v3 の `upgrade` で M6 までの並びを再現する。M7 からは一覧の並びに使わないが、インデックスは残す（消すとスキーマの変更が増えるだけで利点がない） |
| `position` | 新しいリストの先頭の値（4.5 節）。一覧の読み出しには使わない。インデックスはキーを持たないレコードを含めないので、`position` のないリスト（4.5 節）が一覧から消える。一覧は全件を読んでメモリ上で並べる（Issue #118） |
| `*tags`（マルチエントリ） | タグ一覧の取得（`orderBy("tags").uniqueKeys()`）。絞り込み自体はメモリ上で行う |

`items` は `checklists` に埋め込み、独立したテーブルにしない（仕様書 3.2 節）。

### 3.2 読み書きの規則

- 書き込みはすべて `db.transaction("rw", db.checklists, ...)` の中で行い、読み取り→変更→書き込みを 1 トランザクションにする。`toggleItem` の連打で更新が失われないようにするため。
- 書き込みの直前に必ず `updatedAt = now()` を設定する。例外は並び替え（`moveChecklist`）で、`position` だけを書き、`updatedAt` は変えない（仕様書 3.3 節）。
- UI は `useLiveQuery` で購読し、書き込み後の再取得を自分では行わない。例外は一覧の並び替えの楽観表示で、保存がすべて終わったら `listChecklists()` を 1 回読み直して DB の最終値へ合流させる（画面設計書 5.5 節の手順 4。別のタブが先に並びを変えていると、楽観表示の並びと購読値が一致しないまま固まるため）。表示はその後も購読値に戻す。

### 3.3 マイグレーション方針

- スキーマ変更は `db.version(n + 1).stores({...}).upgrade(tx => ...)` を**追加**する。過去の `version(n)` 宣言は削除しない。
- フィールド追加は既定値を `upgrade` で埋める。フィールド削除は `upgrade` で取り除く。型変更は新フィールドに移してから旧フィールドを削除する（2 段階）。
- 各バージョンの固定データを `src/test/fixtures/db-v<n>.json` に置き、`fake-indexeddb` で「v<n> のデータを投入 → 最新バージョンで開く → 期待どおり変換される」テストを必ず書く。
- `version` を上げる PR では、本書 3.1 節と仕様書 3.2 節を同時に更新する。

### 3.4 失敗時の扱い

| 事象 | 原因の例 | 挙動 |
| --- | --- | --- |
| DB を開けない | プライベートブラウジング、ストレージ無効、`VersionError`（新しい版で作った DB を古い版で開いた） | 全画面のエラー表示「データを保存できない環境です」。原因の種類と対処（通常モードで開く、ページを再読み込み）を添える。アプリは続行しない |
| 書き込み失敗 | `QuotaExceededError` | 操作を取り消し、トースト「保存できませんでした。空き容量を確認してください」。チェック操作は楽観更新を巻き戻す |
| 読み取り失敗 | 一時的な障害 | 該当画面にエラー表示と「再試行」ボタン |

## 4. ドメイン層 API のデータ遷移

仕様書 6 章の各関数について、入力・前提・書き込み・失敗を確定する。`now()` は `new Date().toISOString()`。

| 関数 | 入力 | 前提条件 | 書き込む内容 | `updatedAt` | 失敗 |
| --- | --- | --- | --- | --- | --- |
| `listChecklists()` | なし | なし | なし（4.5 節の順で返す） | 変更なし | DB 読み取り失敗 |
| `getChecklist(id)` | `id` | なし | なし | 変更なし | 見つからなければ `undefined`（例外にしない） |
| `createChecklist(input)` | `ChecklistInput` | 正規化・検証を通過 | 新規 `id`、各項目・サブ項目に新規 `id`、`checked=false`、`checkedAt=null`、`createdAt=updatedAt=now()`、`position` は 4.5 節の先頭の値 | `now()` | 検証エラー（`ValidationIssue[]`）、DB 書き込み失敗 |
| `updateChecklist(id, input)` | `id`、`ChecklistInput` | リストが存在。正規化・検証を通過 | `title`/`description`/`tags` を置換。`items` は 4.1 節のマージ規則で置換。`createdAt` と `position` は保持 | `now()` | 見つからない（`ChecklistNotFoundError`）、検証エラー、DB 書き込み失敗 |
| `deleteChecklist(id)` | `id` | なし | 該当ドキュメントを削除 | なし | 見つからなくても成功扱い（冪等） |
| `duplicateChecklist(id)` | `id` | リストが存在 | 新規 `id`、タイトルは 4.2 節の規則、`description`/`tags` をコピー、各項目・サブ項目は親子関係を保ったまま新規 `id` で `checked=false`、`checkedAt=null`、`createdAt=updatedAt=now()`、`position` は 4.5 節の先頭の値 | `now()` | 見つからない、DB 書き込み失敗 |
| `toggleItem(listId, itemId, checked)` | `listId`、`itemId`（項目またはサブ項目）、`checked` | リストと項目が存在 | 4.4 節の規則 | `now()` | 見つからない、DB 書き込み失敗 |
| `resetChecklist(id)` | `id` | リストが存在 | 全項目・全サブ項目を `checked=false`、`checkedAt=null` | `now()` | 見つからない、DB 書き込み失敗 |
| `exportChecklist(id)` | `id` | リストが存在 | なし（5 章の `ExportFile` を返す） | 変更なし | 見つからない |
| `parseImportFile(text)` | ファイル本文 | なし | なし（`Result<ExportFile, ImportError>` を返す） | 変更なし | 5.3 節の `ImportError` |
| `importChecklist(file)` | `ExportFile` | `parseImportFile` を通過 | `createChecklist` と同じ | `now()` | 検証エラー、DB 書き込み失敗 |
| `searchChecklists(query, tags)` | 検索語、タグ配列 | なし | なし（4.5 節の順で返す） | 変更なし | DB 読み取り失敗 |
| `moveChecklist(id, toIndex)` | `id`、`toIndex`（0 始まり。動かした後の位置） | リストが存在 | 4.5 節の規則で `position` を振り直す。ほかの欄は変えない | 変更なし | 見つからない（`ChecklistNotFoundError`）、DB 書き込み失敗 |
| `clearAllData()` | なし | なし | `checklists` を全削除し、`localStorage` の `checklist.settings` を削除 | なし | DB 書き込み失敗 |

失敗の例外は `src/domain/errors.ts` に置く。「見つからない」は `ChecklistNotFoundError`、検証エラーは `ChecklistValidationError`（`issues: ValidationIssue[]`）。DB の例外はそのまま投げる。`NotFoundError` という名前は使わない。Dexie がトランザクション内で投げられた例外を名前で判定し、IndexedDB の同名の例外とみなして `DexieError` に包み直すため（2026-10-23 確認: Dexie 4.4.6 の実際の挙動）。

### 4.1 `updateChecklist` の項目マージ規則

入力の `items` を先頭から順に、各項目の中では項目 → その `children` の順に処理し、出力の `items` を組み立てる。既存の項目の検索は、既存リストの項目とサブ項目を合わせた全体から `id` で引く（段を上げ下げした項目は、項目とサブ項目の間を移っても同じ `id` で見つかる）。

1. 入力項目に `id` があり、既存リストに同じ `id` の項目（またはサブ項目）がある → 既存の `checked` と `checkedAt` を引き継ぎ、`title`/`note`/`url`/`dueDate` は入力で置き換える。
2. 入力項目に `id` がない → 新規項目として `id` を採番し、`checked=false`、`checkedAt=null`。
3. 入力項目に `id` があるが既存リストにない、または同じ `id` が入力（項目とサブ項目を合わせた全体）に 2 回以上現れる（2 回目以降） → 不正入力。`ValidationIssue`（`code: "unknown_id"`、path は `["items", i, "id"]`、サブ項目なら `["items", i, "children", j, "id"]`）で拒否し、何も保存しない。項目の `id` はリスト内で一意（1.3 節）。編集画面は既存項目の `id` を改変も複製もしないため、通常は起きない。
4. 既存リストにあって入力にない項目 → 削除。
5. 出力の順序と親子関係は入力のとおり。
6. 最後に、親（`children` が空でない項目）の `checked` と `checkedAt` を 4.4 節の規則で決め直す。子を加えた・消した・段を変えた結果、親の状態が変わることがある（例: チェック済みの親に未チェックの子を加えると、親は未チェックになる）。

### 4.2 複製時のタイトル

```
suffix = " のコピー"
base   = 元タイトル
if length(base + suffix) > 100:
  base = base の先頭 (100 - length(suffix)) 文字   // コードポイント単位
title  = trim(base) + suffix
```

`trim` の結果 `base` が空になることはない（`100 - 5 = 95` 文字は残る）。

### 4.3 検索の照合規則

- 検索語とリストの `title`、各項目と各サブ項目の `title` を次の正規化後に比較する: `NFKC` 正規化 → 小文字化（`toLowerCase`）→ ひらがな化はしない。
- 検索語を空白で分割し、すべての語を含むリストだけを返す（AND）。
- `tags` 引数が空でなければ、指定タグをすべて持つリストに絞る（AND）。タグの比較は正規化せず完全一致。
- 結果は 4.5 節の順（`position` の昇順）。絞り込んだ結果でも、一覧で並べた順のまま出す。

### 4.4 親子のチェック連動（要件 FR-25）

**親の状態の決め直し**（`syncParent(item)`）: `children` が空でない項目について、

- `checked = children.every((c) => c.checked)`
- `checkedAt = checked ? children の checkedAt の最大値 : null`（ISO 8601 UTC は文字列比較で大小が決まる）

`children` が空の項目は何もしない（子を全部消した親は、その時点の状態を持ったまま通常の項目になる）。この関数は `toggleItem`、`resetChecklist`、`updateChecklist` の書き込みの直前に、すべての項目に当てる。`createChecklist`、`importChecklist`、`duplicateChecklist` は全件未チェックなので当てても結果は同じだが、同じ関数を通す。

**`toggleItem(listId, itemId, checked)` の書き込み**:

| `itemId` の指す先 | 書き込む内容 |
| --- | --- |
| 子を持たない項目 | その項目の `checked` を引数の値に、`checkedAt` を `checked ? now() : null` に（M5 までと同じ） |
| サブ項目 | そのサブ項目を同様に変え、親を `syncParent` で決め直す |
| 子を持つ項目 | `checked === true`: 未チェックの子だけを `checked=true`、`checkedAt=now()` にする（既にチェック済みの子の `checkedAt` は変えない）。`checked === false`: すべての子を `checked=false`、`checkedAt=null` にする。その後 `syncParent` で親を決め直す（結果は引数の値と一致する） |

子を持つ項目の値は、引数の値どおりに子をそろえる。現在の値を反転するのではない（楽観更新の連打で、最後の呼び出しの値が最終値になるようにするため。3.2 節）。

**進捗の数え方**（要件 FR-07）: `countProgress(items)` は、子を持たない項目と、すべてのサブ項目を数える。子を持つ項目自身は数えない。完了数はそのうち `checked` のもの。一覧のカードと詳細画面の両方でこの関数を使う。

### 4.5 一覧の並び順（要件 FR-08）

**並べ方**: `position` の昇順。同じ値が並ぶことは不変条件（1.2 節）で起きないが、壊れたデータでも順が揺れないよう、同じ値なら `updatedAt` の降順、さらに `id` の昇順で決める。`listChecklists` と `searchChecklists` はこの順で返す。

**`position` を持たないリスト**（Issue #118）: Dexie 4 は宣言より新しい版の DB も開き直すので、M7 より前の版のタブ・窓が開いたままだと、v3 への移行の後も前の版のコードが `position` のないリストを書き込む（新規作成、複製、読み込み）。こうしたリストも一覧と検索に出し、先頭に `updatedAt` の降順で置く（前の版で作ったばかりのリストなので、作った版の並びでも先頭にある）。値は次に新しいリストを作るとき（下の「先頭の値」）か、`moveChecklist` のときに振る。読み出しでは書き込まない。

**先頭の値**（新規作成、複製、読み込み）: 同じトランザクションの中で全リストの `position` の最小値を読み、その 1 小さい値にする。リストが 0 件なら `0`。ほかのリストは書き換えない（作るたびに全件を書き直さないため）。例外は `position` のないリストで、今の並び（先頭に `updatedAt` の降順）のまま、`position` の最小値の上に 1 ずつ小さい値を振り、新しいリストはさらにその 1 小さい値にする。値は負になってよい。

**`moveChecklist(id, toIndex)`**:

1. 1 つの `rw` トランザクションの中で、全リストを上の順で読む。`id` がなければ `ChecklistNotFoundError`。
2. `toIndex` を `0` 以上 `件数 − 1` 以下に丸める（範囲外は端に置く。整数でなければ切り捨てる）。
3. 並びから `id` を抜き、`toIndex` の位置に入れ直す。
4. 新しい並びの先頭から `0, 1, 2, …` を振り、値が変わるリストだけ `position` を書き込む（`updatedAt` を含むほかの欄は変えない）。今の位置と同じ `toIndex` なら何も書かない。

並び全体を振り直すのは、連番でなくなった値（先頭に足したリストの負の値、削除で空いた番号）を移動のたびに詰めるため。想定規模（NFR-05 のリスト 200 件）なら書き込みは 1 回のトランザクションで済む。`toIndex` は検索・絞り込みをしていない一覧での位置で、画面はその状態でしか呼ばない（画面設計書 3.1 節）。

## 5. 書き出しファイル

### 5.1 型

```ts
type ExportSubItem = {
  title: string;
  note: string;
  url: string | null;
  dueDate: string | null;
};

export type ExportFile = {
  format: "checklist-export";
  version: 2;                // M6 で 1 → 2。書き出しは常に 2
  exportedAt: string;        // ISO 8601 UTC
  checklist: {
    title: string;
    description: string;
    tags: string[];
    items: (ExportSubItem & { children: ExportSubItem[] })[];
  };
};
```

`version: 1` のファイルは `items[].children` を持たない。読み込みでは 5.3 節の手順で `2` に変換する。

### 5.2 zod スキーマ

```ts
import { z } from "zod";

const cpLength = (s: string) => Array.from(s).length;

/**
 * 各検証は boolean で判定し、違反時は custom issue の params.code に
 * ドメインの ValidationIssue.code を入れる。文言はスキーマに書かず、
 * 5.3 節の変換層で画面設計書 6.1 節の表から引く。
 */
const cpMax = (max: number) => (s: string, ctx: z.RefinementCtx) => {
  if (cpLength(s) > max) ctx.addIssue({ code: "custom", params: { code: "too_long", max } });
};

const httpUrl = (s: string, ctx: z.RefinementCtx) => {
  let ok = false;
  try {
    const u = new URL(s);
    ok = u.protocol === "http:" || u.protocol === "https:";
  } catch {
    ok = false;
  }
  if (!ok) ctx.addIssue({ code: "custom", params: { code: "invalid_url" } });
};

const isoDate = (s: string, ctx: z.RefinementCtx) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  let ok = false;
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    // Date.UTC は 0〜99 年を 1900 年代とみなすので、setUTCFullYear で年をそのまま設定する
    const dt = new Date(0);
    dt.setUTCFullYear(y, mo - 1, d);
    ok = dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
  }
  if (!ok) ctx.addIssue({ code: "custom", params: { code: "invalid_date" } });
};

const itemFields = {
  title: z.string().trim().min(1).superRefine(cpMax(200)),
  note: z.string().default("").superRefine(cpMax(2000)),
  // 上限はコードポイント数で判定する（1.1 節）。zod の .max() は UTF-16 単位なので使わない
  url: z.string().trim().superRefine(cpMax(2000)).superRefine(httpUrl).nullable().default(null),
  dueDate: z.string().superRefine(isoDate).nullable().default(null),
};

/**
 * サブ項目。未知のキーは無視するが、children だけは無視せず拒否する（空配列も拒否する）。
 * 2 段以上のネストを黙って捨てると、書き出した側の項目が消えたことに気づけないため。
 * キーがあれば z.never() の invalid_type になり、5.3.1 節の規則でそのまま invalid_type に変換される
 */
export const exportSubItemSchema = z.object({
  ...itemFields,
  children: z.never().optional(),
});

export const exportItemSchema = z.object({
  ...itemFields,
  children: z.array(exportSubItemSchema).default([]),
});

/** 項目とサブ項目を合わせて 500 件まで（1.2 節）。超過は path ["items"] の too_many */
const totalItems = (items: { children: unknown[] }[], ctx: z.RefinementCtx) => {
  const total = items.reduce((n, item) => n + 1 + item.children.length, 0);
  if (total > 500) ctx.addIssue({ code: "custom", params: { code: "too_many" } });
};

export const exportChecklistSchema = z.object({
  title: z.string().trim().min(1).superRefine(cpMax(100)),
  description: z.string().default("").superRefine(cpMax(1000)),
  tags: z.array(z.string().trim().min(1).superRefine(cpMax(30))).max(20).default([]),
  items: z.array(exportItemSchema).default([]).superRefine(totalItems),
});

export const exportFileV2Schema = z.object({
  format: z.literal("checklist-export"),
  version: z.literal(2),
  exportedAt: z.string().datetime(),
  checklist: exportChecklistSchema,
});
```

- `version: 1` 専用のスキーマは持たない。5.3 節の手順 4 で `1 → 2` に変換してから `exportFileV2Schema` で検証する。v1 の項目に `children` が入っていることはない（v1 の書き出しは持たない）。仮に入っていても変換で上書きせず、そのまま v2 の規則で検証する。

- 未知のキーは **無視**する（zod の既定。`strict()` にしない）。同一バージョン内で将来キーが増えても旧版が読めるようにするため。
- `note`、`url`、`dueDate`、`description`、`tags`、`items` は欠けていても既定値で補う。`title` と `format`、`version`、`exportedAt` は必須。
- スキーマは `src/domain/schema.ts` に置き、入力型の検証（1.5 節）にも同じ部品を使う。
- 文字列の長さ判定はすべて `cpMax`（コードポイント数）で行い、zod の `.max()`（UTF-16 コード単位）は文字列に使わない。配列の件数には `.max()` を使う。
- 単体テストで「上限ちょうどは通り、上限 + 1 文字は `too_long` で拒否される」ことを、絵文字を含む文字列（7 章 `emoji-title`）でも確認する。
- 件数の上限は、項目 500 件、項目 1 件 + サブ項目 499 件、項目 250 件 + 各 1 件のサブ項目のどれも通り、合計 501 件は拒否されることを確かめる。

### 5.3 読み込みの判定順序と `ImportError`

```ts
export type ImportError =
  | { code: "INVALID_JSON" }                              // JSON.parse 失敗
  | { code: "NOT_EXPORT_FILE" }                           // オブジェクトでない、format が違う
  | { code: "UNSUPPORTED_VERSION"; version: unknown }     // version が 1 でも 2 でもない
  | { code: "VALIDATION"; issues: ValidationIssue[] };    // スキーマ違反
```

1. `JSON.parse` に失敗 → `INVALID_JSON`。
2. 値がオブジェクトでない、または `format !== "checklist-export"` → `NOT_EXPORT_FILE`。
3. `version` が `1` でも `2` でもない → `UNSUPPORTED_VERSION`。
4. `version: 1` なら `upgradeV1(value)` で `2` に変換する: `version` を `2` にする。各項目の `children: []` は、次の手順の `exportItemSchema` の既定値（5.2 節）で補われるので、変換では項目に触れない。形の検査もしない（次の手順で検証する）。
5. `exportFileV2Schema.safeParse` に失敗 → `VALIDATION`。zod の issue を 5.3.1 節の規則で `ValidationIssue` に変換する。zod の `message` は使わない。
6. 成功 → `ExportFile`（`version: 2`）を返す。

ファイルサイズは読み込み前に `File.size` で判定し、**20 MB（20,000,000 バイト）** を超えていれば `NOT_EXPORT_FILE` として扱う。

上限の根拠: 各フィールドが上限いっぱいのリストを本アプリ自身が書き出した場合の理論最大を下回ってはならない。最悪ケース（サブ項目を含めて 500 項目すべてでタイトル 200 文字・メモ 2000 文字・URL 2000 文字、全文字が 4 バイトの UTF-8 または 6 バイトの JSON エスケープ `\uXXXX` になる場合）で、項目 1 件あたり約 25 KB、リスト全体で約 13 MB（2 スペースの整形を含む）。20 MB はこれに余裕を持たせた値で、仕様書 4.3 節と画面設計書 3.4 節も同じ値にする。上限を変えるときは 3 箇所を同時に直す。

#### 5.3.1 zod の issue から `ValidationIssue` への変換

変換関数 `toValidationIssues(error: z.ZodError): ValidationIssue[]` を `src/domain/schema.ts` に置き、読み込み（5.3 節）と入力検証（1.5 節）の両方で使う。スキーマには文言を書かず、文言はここで画面設計書 6.1 節の表から引く。

**code の決め方**

| zod の issue | 変換後の `code` |
| --- | --- |
| `custom` で `params.code` がある | `params.code` の値（`too_long` / `invalid_url` / `invalid_date`） |
| `too_small`（文字列。`.min(1)` 違反） | `required` |
| `too_big`（配列。`.max(20)` 違反） | `too_many` |
| `invalid_type`（`undefined` や `null` を含む型違い）、`invalid_value`（`z.literal` 違反）、`invalid_format`（`exportedAt` の datetime 違反）、`invalid_union`、上記以外 | `invalid_type` |

issue の `code` は zod 4 の名前で書く（zod 3 の `invalid_literal` / `invalid_string` は、zod 4 で `invalid_value` / `invalid_format` になった。2026-10-23 確認: zod 4.6.7 の実際の出力）。

**path**: zod の `path` をそのまま使う（例 `["checklist", "items", 0, "url"]`）。

**フィールド名**: `path` の末尾の文字列要素（配列インデックスは飛ばす）を、親に `items` があるかどうかと合わせて次の表で日本語にする。サブ項目（`path` に `children` を含む）も「親に `items` あり」の列を使う。末尾の `children` は、その前に `children` があれば（サブ項目の下の `children`、2 段以上のネスト）「サブ項目」、なければ（項目の下の `children` そのものの型違い）「サブ項目の一覧」にする。項目の `children` が配列でないときに、ネストの文言（画面設計書 6.1 節）を出さないため。「サブ項目の一覧」は 6.1 節の表にないので汎用の文言になる。

| 末尾の要素 | 親に `items` あり | 親に `items` なし |
| --- | --- | --- |
| `title` | 項目名 | タイトル |
| `note` | 補足メモ | — |
| `url` | URL | — |
| `dueDate` | 期限 | — |
| `description` | — | 説明 |
| `tags` | — | タグ |
| `items` | — | 項目 |
| `children`（前に `children` がある） | サブ項目 | — |
| `children`（前に `children` がない） | サブ項目の一覧 | — |
| `format` / `version` / `exportedAt` / `checklist` | — | ファイル形式 |

**message**: 画面設計書 6.1 節の表を（`code`, フィールド名）で引く。該当がなければ同表の「汎用」の行を `code` で引く。

**画面への表示**: 読み込み画面では `path` に `items` のインデックス `i` が含まれるとき「項目 i+1 の <フィールド名>: <message>」、さらに `children` のインデックス `j` が含まれるとき「項目 i+1 のサブ項目 j+1 の <フィールド名>: <message>」、どちらも含まれないとき「<フィールド名>: <message>」の形で出す。サブ項目の `children` そのものの違反（2 段以上のネスト）と、項目・サブ項目そのものの違反（`path` がインデックスで終わる。要素がオブジェクトでないなど）は、フィールド名を付けずに「項目 i+1 のサブ項目 j+1: <message>」「項目 i+1: <message>」。項目の `children` そのものの違反は「項目 i+1 のサブ項目の一覧: <message>」。「の」とフィールド名の間の空白は、フィールド名が英字で始まるとき（`URL`）だけ置く（「項目 3 の URL: …」「項目 1 のサブ項目 2 の期限: …」）。編集画面では `path` に対応する入力欄の直下に `message` だけを出す。

### 5.4 書き出しファイル名

```
checklist-<safeTitle>-<YYYYMMDD>.json
```

- `safeTitle`: タイトルの連続する空白（改行・タブを含む）を `_` 1 個にまとめ、次に `\ / : * ? " < > |` と制御文字（U+0000〜U+001F、U+007F）を `_` に置換し、先頭 50 コードポイントで切る。結果が空か `_` だけなら `untitled`。空白を先にまとめるのは、改行・タブが制御文字でもあり、先に置換すると `_` が連続するため。
- `YYYYMMDD`: 端末のローカル日付。
- 例: タイトル「リリース手順: v2」→ `checklist-リリース手順__v2-20261022.json`。

## 6. 設定データ（localStorage）

| キー | 値 |
| --- | --- |
| `checklist.settings` | `{ "version": 1, "theme": "system" \| "light" \| "dark" }` |

- 読み取り時に JSON として解析できない、`version` が `1` でない、`theme` が 3 値以外のときは、既定値 `{ version: 1, theme: "system" }` で上書きする。
- `localStorage` が使えない環境（例外が出る）では既定値で動作し、変更は保存しない。設定画面での変更はその場の表示には反映するが（利用者の操作に応答する）、保存できないので次の起動では既定値に戻る。例外は画面に出さない。
- Service Worker の更新通知の状態は永続化しない。

## 7. テストデータ

`src/test/fixtures/` に置く固定データ。単体テストと E2E で共有する。

| 名前 | 内容 | 使う場面 |
| --- | --- | --- |
| `empty-list` | 項目 0 件、タグなし | 空状態の表示、進捗 `0 / 0` |
| `release-steps` | 項目 5 件、うち 2 件チェック済み（`checkedAt` あり）、タグ 2 個、URL あり 1 件 | 詳細画面、進捗、書き出し |
| `with-due-dates` | 項目 3 件。`dueDate` が昨日・今日・明日（テスト時に相対で生成） | 期限の 3 状態 |
| `boundary-max` | タイトル 100 文字、説明 1000 文字、タグ 20 個（各 30 文字）、項目 500 件（タイトル 200 文字、メモ 2000 文字） | 上限の受理、性能 |
| `boundary-over` | 上記をそれぞれ 1 文字・1 個超過 | 上限の拒否と文言 |
| `title-98` | タイトル 98 文字 | 複製時の切り詰め（4.2 節）: 結果が 100 文字になり、末尾が「 のコピー」 |
| `emoji-title` | 絵文字と結合文字を含むタイトル（UTF-16 長 > コードポイント数） | 文字数の数え方（1.1 節） |
| `with-sub-items` | 項目 3 件。2 件目がサブ項目 3 件を持ち、うち 1 件チェック済み。1 件目と 3 件目は子なし | 親子のチェック連動、進捗の数え方、詳細と編集の表示 |
| `export-valid.json` | 5.1 節のとおりの正常ファイル（`version: 2`、サブ項目を持つ項目を含む） | 読み込み成功、プレビュー |
| `export-v1.json` | M5 までの `version: 1` の正常ファイル（`children` なし） | `1 → 2` の変換 |
| `export-too-deep.json` | サブ項目の下に `children` がある | `VALIDATION`、`invalid_type`、path `["checklist","items",0,"children",0,"children"]` |
| `export-minimal.json` | `note`/`url`/`dueDate` を省略した項目 | 既定値の補完 |
| `export-not-json.txt` | `{` だけの壊れたファイル | `INVALID_JSON` |
| `export-wrong-format.json` | `format: "other"` | `NOT_EXPORT_FILE` |
| `export-v3.json` | `version: 3`（M5 までの `export-v2.json` から改名） | `UNSUPPORTED_VERSION` |
| `export-invalid-url.json` | `url: "ftp://example.com"` | `VALIDATION`、path `["checklist","items",0,"url"]` |
| `export-invalid-date.json` | `dueDate: "2026-02-30"` | `VALIDATION` |
| `db-v1.json` | バージョン 1 の DB 内容（`release-steps` を含む。項目は `children` を持たない） | v1 → v2 のマイグレーション（3.3 節） |
| `db-v2.json` | バージョン 2 の DB 内容。リスト 3 件で `updatedAt` がすべて異なり、配列の順と `updatedAt` の降順が一致しない。`position` を持たない | v2 → v3 のマイグレーション（`updatedAt` の降順で `0, 1, 2` が振られ、`updatedAt` は変わらない） |

`boundary-max` の 500 件リストは生成関数で作り、ファイルには置かない。

## 8. 未決事項

なし。
