# チェックリスト管理ツール 仕様書

- 作成日: 2026-10-18
- ステータス: 確定（2026-10-22 レビュー完了）
- 改訂: 2026-12-02 サブ項目（3 章、4 章、5 章、6 章、12 章。M6）。2026-12-06 一覧の並び替え（3 章、4 章、5.1 節、5.2 節、6 章、10 章、12 章。M7）。2026-12-21 5.2 節の「編集」と「リセット」の位置の入れ替え（Issue #127）
- 関連文書: [要件定義書](./requirements.md)

## 1. 全体像

ローカルファーストの PWA。サーバーを持たず、すべてのデータをブラウザの IndexedDB に保存する。
GitHub Pages に静的配置し、GitHub Actions で自動デプロイする。

```
ブラウザ
 ├─ React UI（画面）
 ├─ ドメイン層（チェックリスト操作・書き出し/読み込み・検証）
 └─ 永続化層（Dexie → IndexedDB）
        ↑↓ JSON ファイル（書き出し / 読み込み）
```

## 2. 技術スタック

| 分類 | 採用 | 理由 |
| --- | --- | --- |
| 言語 | TypeScript（strict） | 要件 NFR-09 |
| ビルド | Vite | 高速、PWA プラグインが充実 |
| UI | React 19 | 要件 NFR-09。情報量が多く、周辺ライブラリが揃う |
| ルーティング | react-router（`createHashRouter` + `RouterProvider`） | GitHub Pages ではパスベースのルーティングが 404 になるため hash 方式を採る。編集中の離脱確認に使う `useBlocker` はデータルーター専用のため、`<HashRouter>` ではなく `createHashRouter` で構成する |
| 状態・永続化 | Dexie + dexie-react-hooks | IndexedDB を型付きで扱える。`useLiveQuery` で DB 変更が UI に自動反映される |
| スタイル | Tailwind CSS v4 | レスポンシブとダークモード（`dark:` バリアント）を少ない記述で実現。v4 は設定を CSS ファイル側（`@import "tailwindcss"` と `@custom-variant`）で行い、`tailwind.config.ts` は持たない |
| UI コンポーネント | shadcn/ui（Radix UI プリミティブ、Nova プリセット） | ボタン、入力、ダイアログ、メニューなどのアクセシブルな部品を `src/components/ui/` にソースとしてコピーして使う。依存ではなく自分のコードになるため、設計書の文言や挙動に合わせて自由に改変できる。アイコンは lucide-react |
| ドラッグ並び替え | @dnd-kit/core + @dnd-kit/sortable | タッチ対応、キーボード操作対応、軽量 |
| バリデーション | zod | 読み込みファイルの検証と型の共有 |
| ID 生成 | `crypto.randomUUID()` | 追加依存なし |
| PWA | vite-plugin-pwa（Workbox） | Service Worker とマニフェストを自動生成 |
| 単体テスト | Vitest + @testing-library/react + fake-indexeddb | DB 層とコンポーネントをブラウザなしでテスト |
| E2E テスト | Playwright（主要シナリオのみ） | 実機相当の確認。CI では Chromium のみ |
| Lint / Format | Biome | 1 ツールで lint と format を担い設定が少ない |
| CI / CD | GitHub Actions | PR で lint・型検査・テスト・ビルド。main で Pages へデプロイ |
| パッケージ管理 | pnpm（10.16 以上） | ロックファイルを CI で固定。`minimumReleaseAge` による cooldown を使う（2.1 節） |

Node.js は **26**（2026-10-28 に Active LTS 入り。Node 22 / 24 は既に Maintenance）を前提とする。`.node-version` には nodenv や fnm がそのまま解釈できるよう完全なバージョン（例 `26.12.1`）を書き、`package.json` の `engines` は `>=26` とする。CI（`actions/setup-node`）も `.node-version` を参照する。パッチバージョンの更新は Renovate / Dependabot の PR で追う。

M0 時点で採用したバージョン（2026-10-23 確認: npm レジストリの `latest`。以後の更新は Renovate / Dependabot の PR で追う）:

| パッケージ | バージョン | 補足 |
| --- | --- | --- |
| Node.js | 26.12.1 | nodejs.org/dist |
| pnpm | 10.28.0 | `packageManager` で固定 |
| vite | 8.3.5 | |
| react / react-dom | 19.3.1 | |
| react-router | 8.5.0 | `createHashRouter`、`RouterProvider`、`useBlocker` を提供することを確認 |
| typescript | 7.0.2 | `tsc --noEmit` が使えることを確認 |
| tailwindcss / @tailwindcss/vite | 4.3.3 | |
| @biomejs/biome | 2.6.2 | |
| lefthook | 2.2.2 | Git フック（pre-commit で整形、pre-push で verify）。H で導入 |
| shadcn（CLI と実行時パッケージ） | 4.22.1 | `pnpm dlx shadcn@latest add <name>` で部品を追加する。v4 は実行時パッケージ `shadcn`（`shadcn/tailwind.css`）と `cn`（クラス結合）も依存に入る |
| radix-ui / sonner / vaul | 1.8.1 / 2.0.8 / 1.1.2 | shadcn の部品が使うプリミティブ、トースト、ドロワー |
| vitest | 5.0.5 | |
| @testing-library/user-event | 14.6.8 | クリックなど利用者の操作を再現する単体テスト用（#8 で導入） |
| dexie / dexie-react-hooks | 4.4.6 / 4.4.0 | |
| @playwright/test | 1.64.1 | E2E（10 章・11 章）。2026-10-25 確認: npm レジストリの `latest`、2026-10-14 公開。M5 の Issue #68 で導入 |
| vite-plugin-pwa / workbox-window | 2.0.0 / 7.4.1 | Service Worker（Workbox の `generateSW`）とマニフェストの生成（7 章）。`workbox-window` はプラグインの依存だが、pnpm では仮想モジュール `virtual:pwa-register` から解決できずビルドが失敗するため、直接の devDependencies に置く。2026-10-25 確認: npm レジストリの `latest`（2.0.0 は 2026-10-03 公開）。M5 の Issue #66 で導入 |
| zod | 4.6.7 | |

### 2.1 パッケージ管理ポリシー（pnpm）

- パッケージマネージャは **pnpm に統一**する。`npm` / `yarn` のロックファイルは置かず、`package.json` の `packageManager` フィールドで pnpm のバージョンを固定する（Corepack で自動選択）。
- **cooldown を 24 時間に設定する**。公開から 24 時間経っていないバージョンは依存解決の対象にしない。侵害されたパッケージが公開直後に取り込まれる供給網攻撃への対策。

```yaml
# pnpm-workspace.yaml
minimumReleaseAge: 1440   # 分単位。24 時間
```

- cooldown の例外が必要になった場合（セキュリティ修正を即時に取り込みたいなど）は `minimumReleaseAgeExclude` に対象パッケージを列挙し、理由を PR に書く。
- CI は `pnpm install --frozen-lockfile` のみを使い、ロックファイルと異なる解決を許さない。
- 依存更新は Renovate または Dependabot で PR 化し、cooldown を通過したバージョンだけが提案されるようにする（Renovate の `minimumReleaseAge: '1 day'` を併用）。

## 3. データモデル

### 3.1 型定義

```ts
/** チェックリスト本体。IndexedDB には 1 リスト = 1 ドキュメントで保存する */
export type Checklist = {
  id: string;            // UUID v4
  title: string;         // 1〜100 文字、必須
  description: string;   // 0〜1000 文字。空文字可
  tags: string[];        // 各 1〜30 文字。重複なし。最大 20 個
  items: ChecklistItem[];// 配列の順序 = 表示順。サブ項目を含めて最大 500 件
  createdAt: string;     // ISO 8601（UTC）
  updatedAt: string;     // ISO 8601（UTC）。項目のチェックでも更新する。並び替えでは更新しない
  position: number;      // 一覧の並び順（小さいほど上）。整数。リスト間で一意（M7）
};

export type ChecklistItem = {
  id: string;            // UUID v4。リスト内で一意
  title: string;         // 1〜200 文字、必須
  note: string;          // 0〜2000 文字。複数行可。空文字可
  url: string | null;    // http(s) のみ許可。最大 2000 文字
  dueDate: string | null;// "YYYY-MM-DD"（ローカル日付として解釈）
  checked: boolean;
  checkedAt: string | null; // ISO 8601。checked が false のとき必ず null
  children: ChecklistSubItem[]; // サブ項目。配列の順序 = 表示順。空配列可
};

/** サブ項目。項目と同じ内容を持つが、その下にサブ項目は持たない（階層は 1 段まで。要件 FR-11） */
export type ChecklistSubItem = Omit<ChecklistItem, "children">;
```

用途（手順書型 / ToDo 型 / 習慣型）を表すフィールドは持たない。必要ならタグで区別する。

### 3.2 IndexedDB スキーマ（Dexie）

```ts
db.version(1).stores({
  checklists: 'id, updatedAt, *tags',
});
// サブ項目（M6）。インデックスは変えず、既存の各項目に children: [] を補う
db.version(2).stores({
  checklists: 'id, updatedAt, *tags',
}).upgrade(...);
// 一覧の並び替え（M7）。position を加え、既存のリストに updatedAt の降順で 0, 1, 2, … を振る（今の並びのまま）
db.version(3).stores({
  checklists: 'id, updatedAt, position, *tags',
}).upgrade(...);
```

- `items` は `checklists` ドキュメント内に埋め込む。1 リストあたりの項目数は多くても数百件で、常にリスト単位で読み書きするため分割の利点がない。
- 検索（FR-06）は全件を読み込みメモリ上で部分一致させる。想定規模（NFR-05）では十分に速い。
- 設定（テーマ）は `localStorage` の `checklist.settings` キーに JSON で保存する。

### 3.3 不変条件

- `checked === false` のとき `checkedAt === null`。チェック時に現在時刻を設定し、解除時に `null` に戻す。
- `items[].id` と `items[].children[].id` は、合わせてリスト内で一意。
- サブ項目を持つ項目（`children` が空でない）は、`checked === children.every(c => c.checked)`。`checkedAt` は `checked` なら子の `checkedAt` の最大値、そうでなければ `null`（要件 FR-25）。チェック、リセット、編集のすべての書き込みの後にこの規則で項目の状態を決め直す。`children` が空になった項目は、その時点の状態をそのまま持つ。
- `tags` は前後空白を除去し、空文字を除き、重複を除去したうえで保存する。
- すべての書き込みで `updatedAt` を更新する。ただし並び替え（`position` だけの変更）では更新しない。一覧のカードの「更新」は内容の更新日時を示すため。
- `position` はリスト間で一意。一覧は `position` の昇順で並べる。新しく作ったリスト（新規作成、複製、読み込み）は、その時点の最小値より 1 小さい値で先頭に置く（要件 FR-08）。値の振り方はデータ設計書 4.5 節。

## 4. 書き出し・読み込みファイル仕様

### 4.1 形式

- 拡張子 `.json`、UTF-8、MIME `application/json`。
- ファイル名: `checklist-<タイトルをファイル名安全化したもの>-<YYYYMMDD>.json`。

```json
{
  "format": "checklist-export",
  "version": 2,
  "exportedAt": "2026-10-18T03:00:00.000Z",
  "checklist": {
    "title": "リリース手順",
    "description": "本番リリース前に必ず通す確認",
    "tags": ["仕事", "リリース"],
    "items": [
      { "title": "CI が緑であることを確認", "note": "", "url": "https://example.com/ci", "dueDate": null, "children": [] },
      {
        "title": "リリースノートを書く", "note": "前回との差分を箇条書き", "url": null, "dueDate": null,
        "children": [
          { "title": "新機能を書く", "note": "", "url": null, "dueDate": null },
          { "title": "不具合修正を書く", "note": "", "url": null, "dueDate": null }
        ]
      }
    ]
  }
}
```

### 4.2 書き出しルール（FR-31）

- `id`、`createdAt`、`updatedAt`、`position`、`checked`、`checkedAt` は含めない。並び順はその端末の一覧だけのもの。
- 項目の `id` も含めない。読み込み側で採番する。
- 項目とサブ項目の順序と親子関係はそのまま保持する。サブ項目がない項目も `children: []` を書く。

### 4.3 読み込みルール（FR-32〜34）

1. ファイルサイズが 20 MB（20,000,000 バイト）を超えていれば「このアプリの書き出しファイルではありません」と表示して中断。上限は、各フィールドが上限いっぱいのリストを書き出した場合の理論最大（約 13 MB）に余裕を持たせた値。JSON として解析できなければ「JSON ファイルとして読めません」と表示して中断。
2. zod スキーマで検証する。`format` が `checklist-export` でない、または `version` が未対応なら「このアプリの書き出しファイルではありません」と表示して中断。項目の必須違反・文字数超過は該当箇所を示して中断。
3. 検証に通ったらプレビュー（タイトル、タグ、項目一覧）を表示し、「取り込む」で確定する。
4. 取り込み時に新しい `id` と各項目・サブ項目の `id` を採番し、`checked=false`、`checkedAt=null`、`createdAt=updatedAt=現在時刻` で保存する。一覧の先頭に置く（3.3 節）。
5. 同名のリストが既にあっても上書きせず、常に新規追加する（タイトルは変更しない）。

### 4.4 バージョン互換

- `version` は整数。本仕様は `2`（M6 でサブ項目の `children` を加えた）。書き出しは常に `2` で書く。
- 将来フィールドを追加する場合は `version` を上げ、読み込み側は旧バージョンを変換して受け入れる。未知の上位バージョンは拒否する。
- `version: 1` のファイルは、各項目に `children: []` を補って `2` に変換してから検証する。
- サブ項目の下に `children` があるファイル（2 段以上のネスト）は、黙って捨てずに検証エラーで拒否する。

## 5. 画面仕様

ルーティングは react-router の `createHashRouter`（データルーター。URL は hash 形式。例: `https://<host>/checklist/#/lists/<id>`）。

| パス | 画面 |
| --- | --- |
| `#/` | 一覧 |
| `#/lists/new` | 新規作成（編集画面と同じフォーム） |
| `#/lists/:id` | 詳細（実行） |
| `#/lists/:id/edit` | 編集 |
| `#/import` | 読み込み |
| `#/settings` | 設定 |

共通: 画面上部にアプリ名と設定へのリンク。幅 640px 未満では 1 カラム、以上では最大幅 720px の中央寄せ。

### 5.1 一覧（`#/`）

- **表示**: リストをカードで縦に並べる。カードにはタイトル、タグ、進捗（`3 / 10` と進捗バー）、最終更新日時を出す。`position` の昇順（利用者が並べた順。3.3 節）。
- **進捗の数え方**（要件 FR-07）: サブ項目を持たない項目と、すべてのサブ項目を 1 件ずつ数える。サブ項目を持つ項目自身は数えない。詳細画面の進捗も同じ。
- **検索**: 上部の検索ボックスに入力すると、リスト名または項目名（サブ項目名を含む）に部分一致（大文字小文字と全角半角は区別しない）するリストだけを表示する。入力は 150ms デバウンス。
- **タグ絞り込み**: 存在するタグをチップで並べ、選択したタグをすべて含むリスト（AND）に絞る。検索と併用可。
- **操作**: 「新規作成」「読み込み」ボタン。カードのタップで詳細へ。
- **並び替え**（要件 FR-08）: 各カードにドラッグハンドルと「…」メニューを置く。
  - ドラッグ（マウス・タッチ）とキーボード（ハンドルにフォーカスして Space → 矢印 → Space）で並び替えられる。編集画面の項目の並び替えと同じ操作。
  - 「…」メニューの「上へ移動」「下へ移動」で 1 つずつ動かせる。先頭のリストには「上へ移動」、末尾のリストには「下へ移動」を出さない。
  - 並び替えた順は即時に保存する（要件 FR-41 の詳細画面の操作と同じく、保存操作は要らない）。リストの `updatedAt` は変えない。
  - 検索語が空でない、またはタグを 1 つ以上選んでいる間は並び替えできない。ハンドルと「…」メニューを出さず、検索ボックスとタグの下に「検索・絞り込み中は並び替えできません」と添える。表示されていないリストとの前後関係が分からなくなるため。
  - リストが 1 件だけのときは、動かす先がないのでハンドルとメニューを出さない。
- **空状態**: リストが 0 件なら作成と読み込みへの導線を中央に出す。

### 5.2 詳細（`#/lists/:id`）

- **ヘッダー**: タイトル、説明、タグ、進捗バー、「リセット」ボタン（項目が 0 件なら出さない）。
- **項目**: 各行にチェックボックス、タイトル、補足メモ（折りたたみなしでそのまま表示。空なら非表示）、リンク（アイコン付きで別タブに開く）、期限、完了日時。
  - 期限が今日より前で未チェックなら赤系で「期限超過」を示す。今日が期限なら橙系で「今日」を示す。
  - チェック済みはタイトルに取り消し線、完了日時を `10/18 09:30` の形式で表示する。
- **サブ項目**（要件 FR-11、FR-25）: 項目の直下に字下げして並べ、項目と同じ行の形（チェックボックス、メモ、リンク、期限、完了日時）で出す。
  - サブ項目を持つ項目のチェックボックスは、子がすべてチェック済みならチェック、一部なら中間（`indeterminate`）、なければ未チェックで表示し、項目名の下にサブ項目の `完了数 / 総数` を出す。
  - 子をチェック／解除すると親の状態が決め直される。親をチェックすると未チェックの子がすべてチェックされ（既にチェック済みの子の完了日時は変えない）、解除すると子がすべて解除される。中間の親を押すとチェックになる。
- **リセット**: 「すべてのチェックを外しますか？」の確認後、全項目を `checked=false, checkedAt=null` にする。
- **操作メニュー**（右上の「…」）: 編集、複製、書き出し、削除。
  - **編集**: 編集画面（5.3 節）へ進む。
  - **複製**: 「<タイトル> のコピー」というタイトルで、チェック状態を除いた複製を作り、その詳細へ遷移する。複製は一覧の先頭に置く（3.3 節）。接尾辞を付けた結果が 100 文字（3.1 節）を超える場合は、元タイトルの末尾を切り詰めて接尾辞込みで 100 文字に収める。
  - **書き出し**: 4 章のファイルをダウンロードする。
  - **削除**: 確認後に削除し一覧へ戻る。
- **全件完了時**: 進捗バーの横に「すべて完了」を表示し、隣の「リセット」ボタンで次回に備えられる。
- 存在しない `id` なら「リストが見つかりません」と一覧へのリンクを出す。

### 5.3 編集（`#/lists/:id/edit`、`#/lists/new`）

- **リスト情報**: タイトル（必須）、説明（複数行）、タグ（入力して Enter またはカンマで追加、チップで削除）。
- **項目**: 1 行ずつ、タイトル・補足メモ・URL・期限を編集できる。補足メモ以下は「詳細」で開閉する。
  - 行末の「追加」で末尾に空行を追加し、フォーカスを移す。タイトル入力中の Enter でも次の行を追加する。
  - 各行にドラッグハンドルと削除ボタン。ドラッグ（マウス・タッチ）とキーボード（ハンドルにフォーカスして Space → 矢印 → Space）で並び替えられる。
- **サブ項目**（要件 FR-11、FR-16）: サブ項目は親の下に字下げして並べる。各行の「…」メニューに「サブ項目を追加」「1 段下げる」「1 段上げる」を置く。
  - 「1 段下げる」は、通常の項目を直前の通常の項目の末尾のサブ項目にする。先頭の項目と、サブ項目を持つ項目は下げられない（2 段になるため）。
  - 「1 段上げる」は、サブ項目を親の直後の通常の項目にする。その後ろにあった同じ親のサブ項目は、上げた項目のサブ項目になる。
  - 並び替えは同じ親の中だけで行う。通常の項目を動かすと、そのサブ項目も一緒に動く。
  - サブ項目を持つ項目を削除すると、サブ項目も削除する。削除の前に確認ダイアログを出す。
- **保存**: 入力はローカル状態に持ち、「保存」で一括保存して詳細へ戻る。「キャンセル」は変更を破棄（変更があれば確認）。編集画面だけは明示的な保存を採る（要件 FR-41 の例外）。編集途中で誤って項目を消したときに戻せるようにするため。
  - 既存項目の `id`・`checked`・`checkedAt` は保持する（段を上げ下げした項目も保持する）。新規項目は `checked=false`。保存後、サブ項目を持つ項目の状態は 3.3 節の規則で決め直す。
- **バリデーション**: タイトル空、文字数超過、URL が http(s) 以外のときは該当フィールド直下にエラーを出し保存を止める。

### 5.4 読み込み（`#/import`）

- ファイル選択（`accept=".json,application/json"`）とドラッグ＆ドロップ領域。
- 検証結果とプレビューを表示し、「取り込む」で保存して詳細へ遷移。エラー時は理由を表示してやり直せる。プレビューではサブ項目を親の下に字下げして出す。

### 5.5 設定（`#/settings`）

- テーマ: 「OS に合わせる / ライト / ダーク」。
- 全データ削除: 2 段階確認（ボタン → 「削除」と入力）で IndexedDB を初期化する。
- アプリ情報: バージョン、リポジトリへのリンク。

## 6. ドメイン層 API

UI から呼ぶ関数をひとつのモジュール（`src/domain/`）にまとめ、ここだけが Dexie を触る。

```ts
listChecklists(): Promise<Checklist[]>                     // position 昇順（3.3 節）
getChecklist(id): Promise<Checklist | undefined>
createChecklist(input: ChecklistInput): Promise<Checklist>
updateChecklist(id, input: ChecklistInput): Promise<void>  // 既存項目のチェック状態を保持してマージ
deleteChecklist(id): Promise<void>
duplicateChecklist(id): Promise<Checklist>
toggleItem(listId, itemId, checked: boolean): Promise<void> // itemId はサブ項目でもよい。親子の連動は 3.3 節
resetChecklist(id): Promise<void>
exportChecklist(id): Promise<ExportFile>                   // 4 章の形式
parseImportFile(text: string): Result<ExportFile, ImportError>
importChecklist(file: ExportFile): Promise<Checklist>
searchChecklists(query: string, tags: string[]): Promise<Checklist[]> // position 昇順
moveChecklist(id, toIndex: number): Promise<void>          // 一覧の toIndex 番目（0 始まり）へ動かす。updatedAt は変えない（M7）
clearAllData(): Promise<void>
```

`ChecklistInput` は `title / description / tags / items` を持つ。項目（`ChecklistItemInput`）は `title / note / url / dueDate / children` と、既存項目にだけ付く省略可能な `id` を持ち、新規項目は `id` を持たない。サブ項目（`ChecklistSubItemInput`）は `children` を持たない以外は項目と同じ。`checked / checkedAt` は入力に含めず、`createChecklist` は `false / null` で作り、`updateChecklist` は既存項目から引き継ぐ。型の定義はデータ設計書 1.4 節、マージ規則は同 4.1 節。

## 7. PWA

- `manifest.webmanifest`: 名前「チェックリスト」、`display: standalone`、`start_url: ./`、アイコン 192 / 512px（maskable 含む）、テーマカラーはライト・ダーク両対応。
- Service Worker: `generateSW` 方式。ビルド成果物をプリキャッシュし、ナビゲーションは `index.html` にフォールバック。ただし変更の説明（`public/explain-diff/`。11 章）はアプリの一部ではないので、プリキャッシュせず、ナビゲーションのフォールバックからも外す（`globIgnores`、`navigateFallbackDenylist`）。
- 更新: 新しい SW を検出したら画面下部に「新しいバージョンがあります。再読み込み」を出し、ユーザー操作で反映する（自動リロードはしない）。

## 8. テーマ・デザイン方針

- Tailwind v4 の `@custom-variant dark` を `src/index.css` に置き、`html` の `dark` クラスで切り替える。設定が「OS に合わせる」のときは `prefers-color-scheme` を監視して `dark` クラスを付け外しする。
- 色は shadcn/ui のテーマトークン（`--background`、`--foreground`、`--card`、`--muted-foreground`、`--border`、`--primary`、`--destructive` など）を CSS 変数として `src/index.css` に定義し、本アプリ固有の `--warning`（今日が期限）と `--success`（すべて完了）を追加する。両テーマでコントラスト比 4.5:1 以上を保つ。トークン名と値は画面設計書 2.2 節で確定する。
- タップ領域は最小 44px。チェックボックスは行全体をタップ可能にする。
- フォントはシステムフォント（shadcn の Geist は読み込まない。外部通信をしない要件 NFR-07 のため）。アイコンは lucide-react。

## 9. ディレクトリ構成

```
.
├── .claude/
│   └── settings.json   # エージェント用フックと権限の許可リスト（12.2 節）
├── .github/
│   ├── ISSUE_TEMPLATE/ # 受け入れ基準を必須にした Issue テンプレート
│   ├── pull_request_template.md
│   └── workflows/
│       ├── ci.yml      # PR: pnpm verify → playwright install → pnpm verify:e2e
│       └── deploy.yml  # main: build → GitHub Pages
├── CLAUDE.md           # エージェント向けの約束事（12.2 節）
├── docs/               # 本仕様書と設計書（docs/design/）
├── lefthook.yml        # pre-commit / pre-push フック
├── public/             # アイコン、manifest 用画像
│   └── explain-diff/   # 変更の説明（開発者向けの静的 HTML。11 章）
├── src/
│   ├── app/            # ルーティング、レイアウト、テーマ適用
│   ├── pages/          # 画面単位のコンポーネント（ListIndex, ListDetail, ListEdit, Import, Settings）
│   ├── components/     # 再利用部品（画面設計書 4 章）
│   │   └── ui/         # shadcn/ui からコピーした部品。CLI で追加し、必要なら直接改変する
│   ├── domain/         # 型、zod スキーマ、操作関数、書き出し/読み込み
│   ├── db/             # Dexie 定義
│   ├── lib/            # 日付整形、文字列正規化、ファイルダウンロードなどの小道具
│   └── test/           # テスト用セットアップ
├── e2e/                # Playwright
├── .node-version       # Node.js のメジャーバージョン
├── biome.json
├── components.json      # shadcn/ui の設定（スタイル、パス別名、CSS の場所）
├── pnpm-workspace.yaml  # minimumReleaseAge（cooldown）
├── vite.config.ts       # Vite と Vitest の設定（Tailwind v4 は @tailwindcss/vite で読み込む）
└── package.json
```

## 10. テスト方針

| 種別 | 対象 | 観点 |
| --- | --- | --- |
| 単体（domain） | 操作関数、書き出し/読み込み、検索 | 不変条件（3.3）、ファイル形式（4 章）、エラー分類 |
| 単体（UI） | 編集フォーム、項目行、タグ入力 | バリデーション表示、キーボード操作 |
| E2E | US-1, US-4, US-5, US-8, US-9 相当 | 作成→チェック→リセット、書き出し→読み込み、サブ項目の作成→チェック→親の自動完了、一覧の並び替え→チェック・再読み込みでも順が保たれる |

CI では単体テストを必須、E2E は Chromium のみ実行する。

## 11. CI / CD

- **ci.yml**: `pull_request` と `push`（main 以外）で `pnpm install --frozen-lockfile` → `pnpm verify`（中身は `biome ci` → `tsc --noEmit` → `vitest run` → `vite build`。12.2 節 H-1） → `pnpm exec playwright install --with-deps chromium` → `pnpm verify:e2e`（Chromium のみ）。
  - Playwright は `playwright.config.ts` の `webServer` で `vite preview` を起動し、ビルド済み成果物に対して実行する。失敗時は `playwright-report` を `actions/upload-artifact` で保存する。
  - E2E 工程は M5 で追加する。それまでの CI は `vite build` までで終わる。
- **deploy.yml**: `push` to `main` で `vite build --base=/checklist/` → `actions/upload-pages-artifact` → `actions/deploy-pages`。
- `base` はリポジトリ名に合わせ `/checklist/` とし、hash 形式のルーティングを使うため SPA フォールバックは不要。
- 変更の説明: スキル `explain-diff-html`（`.claude/skills/`）で作った PR の説明の HTML を `public/explain-diff/` に置き、アプリと一緒に `/checklist/explain-diff/` で公開する。アプリの一部ではなく、外部の資源を読み込まない（NFR-07）。一覧とファイルの対応と外部資源の有無は `src/explainDiff.test.ts`、Service Worker の対象外であることは `e2e/pwa.spec.ts` が確かめる。

## 12. 開発計画（マイルストーン）

実装（M0 以降）に入る前に詳細設計フェーズ（D）を置き、画面とデータを確定させる。M0 の直後にハーネス構築フェーズ（H）を置き、以降の機能マイルストーン（M1〜M7）は AI エージェント（Claude Code）が H で整えたループで進める。各実装マイルストーンは単独で動く状態で main にマージできる粒度にする。

| M | 内容 | 完了条件 |
| --- | --- | --- |
| D | 詳細設計（12.1 節）: 画面設計とデータ設計を文書化し、本仕様書との差分を反映する | 設計書 2 本がレビューを経て main にマージされ、未決事項が残っていない |
| M0 | プロジェクト初期化: Vite + React + TS、Tailwind、Biome、Vitest、CI、Pages デプロイ | 空のアプリが Pages で表示され、CI が緑 |
| H | ハーネス構築（12.2 節）: エージェントが実装→検証→修正のループを自律的に回せる土台を整える | 12.2 節の完了条件をすべて満たし、M1 相当のダミー変更をエージェントがループだけで完了できる |
| M1 | データ層と一覧・詳細: Dexie スキーマ、domain 関数、一覧表示、新規作成（リストのタイトルと、項目タイトルの追加・削除だけの最小フォーム）、チェック／解除、完了日時、リセット、削除 | US-1 / US-2 が通る |
| M2 | 編集画面の完成: 項目タイトルの編集、補足メモ・URL・期限、タグ入力、ドラッグ並び替え、期限表示、バリデーション | FR-10〜15 が動く |
| M3 | 書き出し・読み込み: ファイル形式、zod 検証、プレビュー、取り込み | US-4 / US-5 が通る |
| M4 | 整理機能: タグ、タグ絞り込み、検索、複製 | US-6 / US-7 が通る |
| M5 | PWA・テーマ・仕上げ: Service Worker、マニフェスト、更新通知、ダークモード、設定画面、E2E | 受け入れ基準（要件 8 章）をすべて満たす |
| M6 | サブ項目（2026-12-02 追加）: データモデルと DB の移行、親子のチェック連動、書き出し形式 version 2、詳細画面の表示、編集画面での追加・段の上げ下げ・並び替え、E2E | FR-07・FR-11・FR-16・FR-25・FR-31 が動き、US-8 が E2E で通る。M5 までの E2E も通る |
| M7 | 一覧の並び替え（2026-12-06 追加）: 並び順のデータと DB の移行、並び替えのドメイン関数、一覧のメニューによる上下移動とドラッグ並び替え、E2E | FR-08 が動き、US-9 が E2E で通る。M6 までの E2E も通る |

### 12.1 詳細設計フェーズ（D）の成果物

本仕様書は「何を作るか」を定めるもので、実装者がそのまま手を動かせる粒度ではない。D フェーズで次の 2 本を `docs/design/` に作り、レビューを経て確定する。確定した内容と本仕様書が食い違う場合は本仕様書を修正する。

**画面設計書（`docs/design/screens.md`）**

- 画面遷移図: 5 章の 6 画面と、ダイアログ（確認、更新通知）の遷移を 1 枚で示す。
- 各画面のワイヤーフレーム: スマートフォン幅（360px）と PC 幅（720px）の 2 パターン。表示要素、空状態、エラー状態、ローディング状態を含む。
- コンポーネント一覧: 画面を構成する部品の名前、受け取る props、発火するイベント。9 章の `components/` の内容を確定する。
- 操作仕様: 各ボタン・入力の挙動、バリデーションの文言、確認ダイアログの文言、キーボード操作、フォーカス移動。
- 状態遷移: 編集画面のローカル状態（未変更 / 変更あり / 保存中 / エラー）と、チェック操作の楽観更新。

**データ設計書（`docs/design/data.md`）**

- エンティティ定義: 3 章の型を基に、各フィールドの型・制約・既定値・必須可否・正規化規則（空白除去、タグ重複除去など）を表で確定する。
- IndexedDB 設計: Dexie のテーブル、インデックス、バージョン番号、マイグレーション方針（スキーマ変更時の `upgrade` 手順）。
- 書き出しファイルの JSON Schema: 4 章の形式を zod スキーマとして確定し、バージョン互換の変換規則を記す。
- 操作ごとのデータ遷移: 6 章の各 API について、入力・前提条件・書き込む内容・`updatedAt` 更新の有無・失敗時の挙動を表で示す。
- 設定データ: `localStorage` に置くキーと値の形式。
- テストデータ: 単体テストと E2E で使う固定データ（境界値を含む）。

### 12.2 ハーネス構築フェーズ（H）

M1 以降の機能開発は AI エージェントに任せる前提で、エージェントが「計画 → 実装 → 検証 → 修正」のループを人の介在なしに回し、人はループの出口（PR）だけをレビューする体制を作る。ハーネスとは、そのループを成立させるための約束事・コマンド・自動チェック・フィードバック経路の総体を指す。

**H-1 単一の検証コマンド（内側のループ）**

- `pnpm verify` を唯一の合格判定とする。中身は `biome ci` → `tsc --noEmit` → `vitest run` → `vite build` の直列実行で、CI の `ci.yml` もこれを呼ぶだけにする。ローカルと CI で判定がずれないようにするため。
- `pnpm verify:e2e` で Playwright（Chromium）を実行する。`verify` には含めず、CI で `verify` の後に別工程で実行する（11 章。`verify` は pre-push と `deploy.yml` でも走り、ブラウザの導入を前提にできないため。M5 の Issue #68 で決定）。
- 各コマンドは失敗箇所をファイル名と行番号付きで標準出力に出し、エージェントがそのまま次の修正に使えるようにする。Vitest は `--reporter=verbose`、Playwright は失敗時にトレースとスクリーンショットを `playwright-report/` に残す。
- `pnpm dev` の起動と `pnpm verify` が、クリーンな環境で `pnpm install --frozen-lockfile` 直後に通ることを H の完了条件に含める。

**H-2 エージェント向けの約束事（`CLAUDE.md`）**

リポジトリ直下に置き、エージェントが毎回読む前提で次を書く。

- プロジェクトの目的と、要件定義書・仕様書・設計書の場所。仕様と実装が食い違ったら仕様を直してから実装する、という優先順位。
- 使うコマンド（`pnpm verify`、`pnpm dev`、`pnpm verify:e2e`）と、pnpm 以外を使わないこと。
- 作業の進め方: Issue の受け入れ基準を読む → 失敗するテストを先に書く → 実装 → `pnpm verify` が通るまで修正 → 小さな PR。1 PR は 1 マイルストーンの一部に限定する。
- コード規約のうち Biome で機械的に検出できないもの（ドメイン層だけが Dexie を触る、UI 文言は日本語、境界では zod で検証する、など）。
- やってはいけないこと: テストのスキップや削除で緑にする、`--no-verify`、ロックファイルの手編集、cooldown の除外追加を黙って行う。

**H-3 自動ガードレール**

- Git フック（lefthook）: `pre-commit` で変更ファイルに `biome check --write`、`pre-push` で `pnpm verify`。
- Claude Code のフック（`.claude/settings.json`）: ファイル編集後に Biome を当て、`pnpm verify` 以外の手段で CI を通そうとする操作（テストファイルの削除など）を警告する。
- クラウドセッション用の `SessionStart` フック: セッション開始時に `pnpm install --frozen-lockfile` を走らせ、エージェントが最初から `pnpm verify` を実行できる状態にする。
- 権限の許可リスト: `pnpm` の各スクリプトと読み取り系コマンドを事前承認し、エージェントが確認待ちで止まらないようにする。

**H-4 作業単位の定義（外側のループ）**

- GitHub Issue テンプレート: 「目的」「受け入れ基準（検証可能な箇条書き）」「対象外」「関連する仕様の節」を必須項目にする。マイルストーン M1〜M5 を、このテンプレートで Issue に分割する。
- PR テンプレート: 「対応 Issue」「変更点」「`pnpm verify` の結果」「仕様書を更新したか」を必須項目にする。
- ブランチ運用: `main` 直 push を禁止し、PR には CI 緑と 1 人以上のレビュー（Copilot レビューを含む自動レビューの指摘がすべて解決済み）を必須にする。
- 自動レビュー: Copilot レビューを PR 作成時に自動で走らせ、指摘への対応もエージェントのループに含める。

**H-5 ループの計測**

- CI の所要時間と `pnpm verify` の所要時間を記録し、内側のループが 2 分、CI が 5 分を超えたら分割やキャッシュで短縮する。ループが遅いとエージェントは検証を省略し始めるため、速度そのものを品質要件として扱う。
- 1 Issue あたりの PR 往復回数（人のレビューで差し戻した回数）を見て、2 回を超える Issue は受け入れ基準か `CLAUDE.md` の記述不足として扱い、ハーネス側を直す。

**H の完了条件**

1. クリーンな環境で `pnpm install --frozen-lockfile && pnpm verify` が通る。
2. `CLAUDE.md`、Issue / PR テンプレート、lefthook、`.claude/settings.json`（フックと許可リスト）がそろっている。
3. ブランチ保護が有効で、CI 緑と自動レビューの解決が必須になっている。
4. 試験として、M1 の一部（例: 一覧画面にリストのタイトルを表示する）を Issue 化し、エージェントが人の操作なしに PR を作り、`pnpm verify` と自動レビューを通せる。

### M0 の具体的な初期タスク

1. `pnpm create vite` で React + TypeScript テンプレートを生成し、`tsconfig` を strict にする。`packageManager` を設定し、`pnpm-workspace.yaml` に `minimumReleaseAge: 1440` を置く。
2. Tailwind、Biome、Vitest、@testing-library/react、fake-indexeddb を導入し、サンプルテストを 1 本通す。
3. `ci.yml` と `deploy.yml` を追加し、リポジトリ設定で Pages のソースを GitHub Actions にする。
4. `src/domain/types.ts` と `src/db/index.ts` に 3 章の型とスキーマを置く。

## 13. 未決事項

なし。レビューで変更があればここに記録する。
