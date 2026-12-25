# AI エージェントと進めるプロジェクトの指示書（他のプロジェクトへそのまま渡す）

- 作成日: 2026-12-25
- ステータス: 確定（2026-12-25 レビュー完了）
- 関連文書: このファイルは単独で使えるように書いてある。出典のリポジトリは <https://github.com/Kuchitama/checklist>

> 次のプロジェクトに渡すときは、上の 3 行（作成日・ステータス・関連文書）を消してよい。

---

## このファイルの使い方（人が読む）

このファイルは、AI エージェント（Claude Code など）に新しいプロジェクトを進めさせるための指示書。ローカルファーストのチェックリスト PWA を、要件定義から 7 つのマイルストーンまでエージェントと作った経験から、次の 5 つをまとめた。

1. 進め方（要件 → 仕様 → 設計 → 雛形 → ハーネス → マイルストーン）
2. ハーネスエンジニアリング（エージェントが人の手を借りずに「計画 → 実装 → 検証 → 修正」を回すための土台）
3. PWA（オフライン動作、ホーム画面への追加、更新の通知、iOS のホーム画面アプリの落とし穴）
4. ローカルファーストのデータ保存と共有（サーバーを持たず、ブラウザの IndexedDB に保存し、JSON ファイルで書き出し・読み込みする）
5. Claude Code のフック・スキルと、使った Vite のプラグイン

使い方:

1. このファイルを新しいリポジトリに置く（例: `docs/agent-playbook.md`）。
2. 下の「0. プロジェクトの設定」の表の「値」の列を埋める。PWA やデータ共有を使わないなら「使わない」と書く。
3. エージェントに次のように頼む。

   ```text
   docs/agent-playbook.md を最後まで読み、「1. あなたへの基本の指示」に従って、「2. 進め方」のステップ 1 から始めてほしい。
   ステップごとに成果物を PR にし、私の確認が取れてから次のステップに進むこと。
   ```

4. 以降は、ステップごとに PR を確認し、「次へ進んで」と伝える。一度に全部をやらせない。前のステップの決定が、後のステップの前提になるため。

本文に出てくる「参考実装」は、出典のリポジトリの実際のファイルへのリンク（コミットを固定した GitHub の URL）。読まなくても本文だけで進められるように書いてあるが、エージェントがネットワークに出られるなら、読ませると精度が上がる。

---

## 0. プロジェクトの設定（人が埋める）

エージェントは、本文の〈 〉で囲んだ名前を、この表の値に読み替えること。値が空の行は、ステップ 1 で人に質問して埋めること。

| 名前 | 意味 | 値 | 記入例（出典のリポジトリ） |
| --- | --- | --- | --- |
| 〈プロダクト〉 | 作るもの（1〜2 文） | | ローカルファーストのチェックリスト管理 Web アプリ（PWA） |
| 〈リポジトリ〉 | GitHub の owner/name | | Kuchitama/checklist |
| 〈オーナー〉 | 判断をする人（GitHub のハンドル名） | | リポジトリのオーナー |
| 〈言語〉 | 文書・コミット・PR・UI・コメントの言語 | | 日本語（識別子は英語） |
| 〈パッケージマネージャ〉 | 依存の管理（これ以外を使わない） | | pnpm |
| 〈ランタイム〉 | 実行環境と版の決め方 | | Node.js。版は `.node-version` と `package.json` の `engines` |
| 〈技術スタック〉 | 主な技術（ステップ 2 で確定する） | | Vite + React + TypeScript、Tailwind CSS、shadcn/ui |
| 〈検証コマンド〉 | 唯一の合格判定 | | `pnpm verify`（lint → 型検査 → 単体テスト → ビルド） |
| 〈E2E コマンド〉 | ブラウザのテスト | | `pnpm verify:e2e`（Playwright、Chromium） |
| 〈配布先〉 | 公開の方法 | | GitHub Pages（静的配置、サブパス `/<リポジトリ名>/`） |
| 〈PWA〉 | 8 章を使うか | | 使う |
| 〈データ共有〉 | 9 章を使うか | | 使う（IndexedDB に保存し、JSON ファイルで共有） |
| 〈外部通信〉 | 解析・外部 API を使うか | | 使わない（認証情報を持たない） |

---

## 1. あなた（エージェント）への基本の指示

このファイルを渡されたエージェントは、次を守ること。

1. **このファイルを最後まで読んでから始める。** 章をまたいで参照している箇所がある。
2. **成果物は最初からリポジトリ内のファイルに書く。** チャットにだけ残る状態を作らない。セッションは途中で切れる。
3. **曖昧なら、選択肢と推奨案を添えて質問する。** 推測で決めて進めない。ただし、慣習で決まることや、コードを読めば分かることは質問しない。
4. **時間で変わる事実は記憶で書かない。** バージョン番号、LTS やサポート期限、価格、API の仕様変更などは、書く時点で公式の一次情報（リリーススケジュール、公式ドキュメント、変更履歴、パッケージレジストリ）を確かめ、`Node.js 26（YYYY-MM-DD 確認: 出典）` のように確認日と出典を書く。確かめられなければ「未確認」と書き、断定しない。このファイルに出てくる版も、出典のリポジトリで使った版で、最新とは限らない。
5. **文書の優先順位は「要件定義書 > 仕様書 > 設計書 > 実装」。** 下位が上位と食い違ったら、上位を直してから下位を直す。仕様を変えずに実装だけ変えない。実装中に仕様の不備に気づいたら、同じ PR で仕様書も直す。
6. **ステップの完了条件を満たすまで次へ進まない。** 例外は〈オーナー〉が決め、決定を文書に記録する。次のステップ（マイルストーン）に着手するのは〈オーナー〉の確認を取ってから。
7. **main へ直接コミットしない。** main から目的を表す名前のブランチ（`docs/…`、`feat/…`、`fix/…`）を切り、PR で取り込む。
8. **〈言語〉で書く。** 文書、コミットメッセージ、PR、UI の文言、コード内のコメントはすべて〈言語〉。識別子は英語。
9. **秘密情報と個人情報をリポジトリに入れない**（7.8 節）。

---

## 2. 進め方（ステップと完了条件）

| ステップ | 内容 | 成果物 | 完了条件 |
| --- | --- | --- | --- |
| 1 | 要件定義（3 章） | `docs/requirements.md` | 〈オーナー〉がレビューし、ステータスを「確定」にしてマージした |
| 2 | 仕様（4 章） | `docs/spec.md` | 同上。要件 ID がすべて仕様のどこかで参照されている |
| 3 | 詳細設計（5 章） | `docs/design/screens.md`、`docs/design/data.md` | 同上 |
| 4 | M0: 雛形と配布（6 章） | 空のアプリ、検証コマンド、CI、配布 | 空のアプリが〈配布先〉に表示され、CI が緑 |
| 5 | H: ハーネス（7 章） | CLAUDE.md、フック、テンプレート、ブランチ保護、計測 | 7.1 節の完了条件 |
| 6〜 | M1 以降: 機能 | マイルストーンごとの Issue と PR、振り返り | 仕様書の開発計画に書いた各 M の完了条件 |

- ステップ 4 より前に、機能の実装を始めない。ステップ 5 のハーネスの検証（`install --frozen-lockfile` と〈検証コマンド〉）は、ステップ 4 の雛形があって初めて動く。
- 〈PWA〉と〈データ共有〉を使うなら、8 章と 9 章の内容をステップ 2・3 で仕様書と設計書に取り込み、M1 以降のマイルストーンに分けて実装する。
- 11 章の落とし穴は、該当する技術を使うときに `docs/harness.md` の「既知の制約」に写し、テストの準備に反映する。

### 2.1 文書の規約

- 文書の先頭に「作成日」「ステータス」「関連文書」を置く。ステータスは `ドラフト（レビュー待ち）` か `確定（YYYY-MM-DD レビュー完了）`。main には確定にしてからマージする。
- 仕様・設計の PR を出す前に、次を自分で確かめる。
  - 要件 ID（FR / NFR）が仕様のどこかで参照され、取りこぼしがない。
  - 各マイルストーンの完了条件が、そのマイルストーンの範囲だけで達成できる。
  - 文字数などの制約が、派生する値（複製したときのタイトルなど）にも効いている。
  - CI の手順がテスト方針と一致している。
  - 同じ事柄が複数の節に書かれている場合、内容が一致している（値を変えるときは全部の箇所を同時に直す。同じ値がどこにあるかを本文に書いておく）。

---

## 3. 要件定義書の書き方（ステップ 1）

`docs/requirements.md` に、次の構成で書く。不明な点は、選択肢と推奨案を添えて先に質問する。

1. 背景と目的
2. ゴール（できるようになること）
3. 利用者と利用場面、代表的なユースケース（US-1 から番号を振る。1 つ 1〜2 文で、利用者の言葉で書く）
4. 機能要件（FR-01 から。表で「ID / 内容 / 優先度（必須・推奨）」。方針の決定も「必須（方針）」として書く。例: 履歴を持たない）
5. 非機能要件（NFR-01 から）: 配布の形態、オフライン、レスポンシブ（最小幅と、押せる要素の大きさ）、ダークモード、性能（件数と時間）、アクセシビリティ、プライバシー（解析・外部通信の有無）、UI の言語、技術の制約
6. スコープ外（今回は作らないもの。後から頼まれやすいものほど書く）
7. 前提・制約
8. 受け入れ基準（リリース判定）: どの端末・ブラウザで、どのユースケースを通せばリリースとするか

---

## 4. 仕様書の書き方（ステップ 2）

`docs/spec.md` に、要件定義書をもとに書く。

- 技術選定は表で「分類 / 採用 / 理由」。採用した版は、パッケージレジストリなどの一次情報で確かめ、確認日と出典を書く。ライブラリを足す・替えるときは、先にこの表を更新し、理由を PR に書く。
- パッケージ管理の方針（〈パッケージマネージャ〉に統一、ロックファイルの固定、公開直後の版を避ける cooldown。7.7 節）を独立した節にする。
- データモデル（型定義、DB のスキーマ、不変条件）、書き出し・読み込みのファイル仕様（9.2 節）、画面ごとの仕様、ドメイン層の API、PWA（8 章）、テーマ、ディレクトリ構成、テスト方針（単体・E2E で何を確かめるか）、CI/CD を書く。
- 開発計画は「D（詳細設計）→ M0（雛形と配布）→ H（ハーネス）→ M1〜」とし、マイルストーンごとに範囲と完了条件を書く。完了条件は「ユースケース US-n が通る」「FR-n が動く」のように検証できる文にする。
- 未決事項は最後の章にまとめ、決まったら本文へ移す。

---

## 5. 詳細設計書の書き方（ステップ 3）

実装者が迷わず画面とコンポーネントに落とせる粒度で書く。

**画面設計書（`docs/design/screens.md`）**

- 画面遷移図と、画面遷移を伴わないダイアログの表（ダイアログ / 起点 / 確定時）。起点を変えたら、この表も直す。
- 寸法の規則（最小幅、押せる要素は 44px 以上、余白）と色のトークン（CSS 変数）。色は、文字は背景と 4.5:1 以上、線や枠などの非テキストは 3:1 以上を、ライト・ダークの両方で計算し、計測値と計測日を書く。
- 画面ごとの ASCII のワイヤーフレーム、要素の表、状態の表（空・ローディング・エラー・見つからない）。
- 共通コンポーネントの表（名前、役割、ライブラリ、端末幅による切り替え）。
- 操作仕様（キーボード、フォーカスの行き先、読み上げ）。
- 文言の一覧（エラー、空状態、確認ダイアログ）。
- 状態遷移（編集中のローカル状態、楽観更新の手順と失敗時の巻き戻し）。

**データ設計書（`docs/design/data.md`）**

- エンティティ定義（各フィールドの型、必須、文字数の上限、文字数の数え方）。
- 正規化と検証の順序。
- 時刻と日付の扱い（UTC の ISO 文字列か、端末のローカル日付か）。
- DB のスキーマ、索引、マイグレーション方針、失敗時の扱い（開けない・書けない・読めない）。
- ドメイン層の API ごとのデータの変化。
- 書き出しファイルの型、検証スキーマ、読み込みの判定順序とエラーの種類（9.2 節）。
- テストデータ（架空の内容。`example.com` などの予約済みの値を使う）。

---

## 6. M0: 雛形と配布（ステップ 4）

1. 〈技術スタック〉の空のアプリを作る。〈ランタイム〉の版を固定するファイルを置く。〈パッケージマネージャ〉の版も、採用する版を一次情報で確かめてから固定する（pnpm なら `package.json` の `"packageManager": "pnpm@<版>"`）。7.7 節の CI の `pnpm/action-setup` は版を省略していて、この指定から版を読むので、ないと失敗する。
2. 〈検証コマンド〉を作る。中身は lint → 型検査 → 単体テスト → ビルドの直列実行。
3. CI（GitHub Actions）で、`install --frozen-lockfile` → 〈検証コマンド〉を走らせる（7.7 節の `ci.yml`）。
4. 〈配布先〉へのデプロイのワークフローを作る。GitHub Pages のサブパスに置くなら、ビルドに `--base=/<リポジトリ名>/` を渡す。パスでルーティングすると 404 になるので、hash のルーティング（React Router なら `createHashRouter`）を使う。
5. 完了条件: 空のアプリが〈配布先〉に表示され、CI が緑。

---

## 7. ハーネス（ステップ 5）

ハーネスとは、エージェントが「計画 → 実装 → 検証 → 修正」を人の介在なしに回し、人は出口の PR だけを見ればよい状態にするための、約束事・コマンド・自動チェック・フィードバック経路の総体。5 つの層に分けてそろえ、`docs/harness.md` に「層 / 仕組み / 場所 / 導入時期」の表と運用規則を書く。

| 層 | 中身 | 節 |
| --- | --- | --- |
| H-1 検証 | 単一の検証コマンドと E2E | 7.2 |
| H-2 約束事 | エージェント向けの規則（CLAUDE.md） | 7.3 |
| H-3 自動ガードレール | Git フック、Claude Code のフックと許可リスト | 7.4、7.5 |
| H-4 作業単位 | Issue / PR テンプレート、ブランチ保護、自動レビュー、依存更新、秘密情報の検査 | 7.6〜7.9 |
| H-5 計測 | ループの速さと差し戻しの回数、振り返り | 7.10、7.14 |

### 7.1 完了条件

1. クリーンな環境で `〈パッケージマネージャ〉 install --frozen-lockfile && 〈検証コマンド〉` が通る。
2. CLAUDE.md、Issue / PR テンプレート、Git フック、`.claude/settings.json`（フックと許可リスト）がそろっている。
3. ブランチ保護が有効で、CI 緑と秘密情報の検査が必須チェックになっている。
4. 試験として、M1 の小さな一部を Issue にし、あなたが人の操作なしに PR を作り、検証と自動レビューを通せる。結果（人の差し戻しの回数、自動レビューの指摘、所要時間、見つかった問題と対処）を `docs/harness.md` に記録する。

### 7.2 H-1 検証コマンド

- 〈検証コマンド〉を唯一の合格判定にする。CI もこれを呼ぶだけにして、手元と CI の判定をずらさない。
- 〈E2E コマンド〉は別にする。pre-push とデプロイのワークフローはブラウザの導入を前提にしないため、〈検証コマンド〉には含めず、CI で〈検証コマンド〉の後に別工程で走らせる。失敗時はレポートを成果物として保存する。
- 各コマンドは、失敗箇所をファイル名と行番号つきで出す（単体テストは詳しい出力、E2E は失敗時のトレースとスクリーンショット）。
- ネットワークが閉じた環境でもブラウザを用意できるよう、E2E の設定で既存の Chromium のパスを環境変数から渡せるようにしておく（例: `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`）。

### 7.3 H-2 CLAUDE.md

リポジトリ直下に `CLAUDE.md` を置く。エージェントが毎回読む前提で、人が読んでも通用する内容にする。次の雛形の〈 〉を埋め、プロジェクトに合わせて書き足す。禁止事項はフック（7.5 節）でも機械的に拒否するが、最後の砦はブランチ保護と CI だという前提で書く。

````markdown
# CLAUDE.md

このリポジトリで作業する AI エージェント向けの約束事。人が読んでも同じ内容が通用する。

## 1. このプロジェクト

〈プロダクト〉。

| 文書 | 役割 |
| --- | --- |
| `docs/requirements.md` | 要件定義書。何を作るか、作らないか |
| `docs/spec.md` | 仕様書。技術選定、データモデル、画面、API、開発計画 |
| `docs/design/` | 詳細設計書（画面、データ） |
| `docs/harness.md` | 開発ループの土台（フック、テンプレート、計測）と作業ループ、既知の制約 |
| `docs/security.md` | 秘密情報・個人情報の取り扱い |
| `docs/retrospective-*.md` | 各マイルストーンの振り返り |

優先順位: 要件定義書 > 仕様書 > 設計書 > 実装。下位が上位と食い違ったら、上位を直してから下位を直す。実装中に仕様の不備に気づいたら、同じ PR で仕様書も直す。

## 2. 開発フェーズ

仕様書の開発計画のとおり D → M0 → H → M1 〜 の順に進める。〈今どこまで終わったかを、終わるたびに書く〉。完了条件を満たさないまま次へ進まない。次の M に着手するのは人の確認を取ってから。

## 3. 既定値（聞かずに従う）

- 言語: 文書、コミットメッセージ、PR、UI 文言、コード内コメントは〈言語〉。識別子は英語。
- パッケージマネージャ: 〈パッケージマネージャ〉のみ。cooldown（公開直後の版を避ける設定）を除外設定で回避しない。
- ランタイム: 〈ランタイム〉。
- 技術スタック: 仕様書の技術選定に従う。ライブラリを足す・替えるときは仕様書を先に更新し、理由を PR に書く。
- 配布: 〈配布先〉。
- ブランチ: main へ直接コミットしない。main から `docs/…`、`feat/…`、`fix/…` を切り、PR で取り込む。

## 4. 事実確認の規則

時間で変わる事実（バージョン、LTS、サポート期限、価格、API の変更）は記憶で書かない。書く時点で一次情報を確かめ、確認日と出典を書く。確かめられなければ「未確認」と書く。

## 5. 作業の進め方

1. 目的と受け入れ基準を Issue か依頼文から特定する。曖昧なら選択肢と推奨案を添えて質問する。受け入れ基準ごとに失敗するテストを先に書いてから実装する。
2. 成果物は最初からリポジトリ内のファイルに書く。
3. 論理的なひとまとまりごとにコミットする。1 行目に何をしたかを書き、必要なら本文に理由を書く。
4. push したら、PR テンプレートに沿って PR を作る。
5. PR のイベント（レビュー、CI、マージ）を購読し、言われなくても対応する。
6. 1 つの PR は 1 つの目的に限る。別の問題に気づいたら、Issue にして別の PR にする。
7. マージの条件と、マイルストーンの区切りでやること: 〈7.11 節の内容を写す〉
8. 実装の PR を出す前の自己確認: 〈7.12 節の内容を写す。振り返りのたびに足す〉

## 6. レビュー対応の型

〈7.13 節の内容を写す〉

## 7. 文書の規約

- 文書の先頭に「作成日」「ステータス」「関連文書」を置く。main には「確定」にしてからマージする。
- 仕様・設計の PR を出す前に、要件 ID の取りこぼし、完了条件の閉じ方、派生する値の制約、CI とテスト方針の一致、同じ事柄の記述の一致を確かめる。

## 8. 禁止事項

- テストのスキップ、削除、`expect` の緩和でチェックを通すこと。
- `--no-verify` でフックを飛ばすこと。
- ロックファイルの手編集。
- cooldown の除外を、PR 本文に理由を書かずに足すこと。
- 他人のブランチでの履歴の書き換え（rebase、amend、force push）。
- 〈外部通信を使わないなら〉外部サービスへのデータ送信や解析ツールの導入。
- 人のレビューの代理送信・承認。PR のマージは 5 章 7 の条件を満たすときだけ。
- 認証情報、個人情報、内部情報をリポジトリに入れること（10 章）。

## 9. コマンド

| コマンド | 内容 |
| --- | --- |
| `〈パッケージマネージャ〉 install --frozen-lockfile` | 依存の導入。ロックファイルと異なる解決を許さない |
| `〈検証コマンド〉` | 唯一の合格判定 |
| `〈E2E コマンド〉` | ブラウザのテスト。CI で〈検証コマンド〉の後に別工程で走る |

〈検証コマンド〉が通らない変更を push しない。Git フックが pre-commit で整形、pre-push で〈検証コマンド〉を走らせる。

## 10. 秘密情報と個人情報

〈7.8 節の要点を写す〉
````

### 7.4 H-3 Git フック（lefthook）

pre-commit で変更ファイルを整形し、pre-push で〈検証コマンド〉を走らせる。`package.json` の `prepare` スクリプトで有効にする（`"prepare": "lefthook install"`）。フックを一時的に外すときは環境変数 `LEFTHOOK=0` を使い、`--no-verify` は使わない。

`lefthook.yml`（整形ツールが Biome、〈パッケージマネージャ〉が pnpm の例）:

```yaml
pre-commit:
  commands:
    biome:
      glob: "*.{ts,tsx,js,jsx,mjs,json,css,html}"
      run: pnpm exec biome check --write --no-errors-on-unmatched {staged_files}
      stage_fixed: true

pre-push:
  commands:
    verify:
      run: pnpm verify
```

### 7.5 H-3 Claude Code のフックと許可リスト

`.claude/settings.json` に、次の 3 つのフックと許可リストを置く。

1. **SessionStart**: 依存をロックファイルに同期する。クラウドのセッションでも、最初から〈検証コマンド〉を実行できるようにするため（`prepare` で Git フックも有効になる）。
2. **PreToolUse（Bash）**: CLAUDE.md の禁止事項に当たるコマンドを拒否する（下の `guard-bash.mjs`）。
3. **PostToolUse（Write|Edit）**: 編集したファイルを整形する（下の `format.mjs`）。

`.claude/settings.json`（pnpm と Biome の例。許可リストは日常の操作で確認待ちにならないためのもの）:

```json
{
  "$schema": "https://json.schemastore.org/claude-code-settings.json",
  "permissions": {
    "allow": [
      "Bash(pnpm *)", "Bash(node *)",
      "Bash(git status*)", "Bash(git diff*)", "Bash(git log*)", "Bash(git show*)",
      "Bash(git branch*)", "Bash(git fetch*)", "Bash(git add*)", "Bash(git commit*)",
      "Bash(git checkout*)", "Bash(git switch*)", "Bash(git merge*)", "Bash(git push*)",
      "Bash(ls*)", "Bash(cat *)", "Bash(grep *)", "Bash(find *)", "Bash(wc *)"
    ]
  },
  "hooks": {
    "SessionStart": [
      { "hooks": [ { "type": "command", "command": "cd \"${CLAUDE_PROJECT_DIR:-.}\" && pnpm install --frozen-lockfile", "timeout": 300 } ] }
    ],
    "PreToolUse": [
      { "matcher": "Bash", "hooks": [ { "type": "command", "command": "node \"${CLAUDE_PROJECT_DIR:-.}/.claude/hooks/guard-bash.mjs\"", "timeout": 10 } ] }
    ],
    "PostToolUse": [
      { "matcher": "Write|Edit", "hooks": [ { "type": "command", "command": "node \"${CLAUDE_PROJECT_DIR:-.}/.claude/hooks/format.mjs\"", "timeout": 60 } ] }
    ]
  }
}
```

**`.claude/hooks/guard-bash.mjs` の仕様**（依存なしの Node.js で書く。標準入力でフックの JSON を受け、`tool_input.command` を調べる。拒否するときは理由を標準エラーに出して終了コード 2）:

- 拒否するもの:
  - `git commit` / `push` / `merge` の `--no-verify`
  - テストファイル（`*.test.*`、`*.spec.*`）の `rm` と `git rm`
  - main への force push（`--force`、`-f`、`--force-with-lease`、`+main`、`:main`）
  - 許可しないパッケージマネージャ（pnpm を使うなら `npm`、`npx`、`yarn`）
- 判定は、コマンド文字列をシェル風に分割した単語の列に対して行う。ヒアドキュメントの本文（コミットメッセージや文書）は判定しない。引用は外して判定する（`rm "a.test.ts"` も拒否する）。`echo "rm a.test.ts"` のように、引数の中に禁止語が出るだけなら拒否しない。
- `sudo`、`env`、`VAR=x` の前置き、`/usr/bin/git` のようなパスつきの呼び出しと、`|` `||` `&&` `;` `&` 改行 `(` `)` `$(` で区切られた各コマンドにも効かせる。
- 単体テストを書き、拒否すべきものと通すべきもの（ヒアドキュメントの中の禁止語、`echo` の引数）を両方確かめる。
- 網羅には限りがあるので、最後の砦はブランチ保護と CI だと `docs/harness.md` に書く。

**`.claude/hooks/format.mjs` の仕様**: 編集したファイル（`tool_input.file_path`）がプロジェクト内で対象の拡張子なら、整形ツールを当てる（例: `pnpm exec biome check --write <file>`）。失敗しても作業を止めない（終了コード 0）。

フックは、セッション開始時に `.claude/settings.json` があった場合にだけ自動で読み込まれる。初めて取り込んだ後は `/hooks` を一度開くか、セッションを再起動する。

参考実装: [guard-bash.mjs](https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/.claude/hooks/guard-bash.mjs)、[format.mjs](https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/.claude/hooks/format.mjs)

### 7.6 H-4 Issue / PR テンプレート

**`.github/ISSUE_TEMPLATE/task.yml`**（1 Issue = 1 PR。補足以外は必須）:

```yaml
name: 作業（タスク）
description: 1 つの PR で完了させる作業の単位。受け入れ基準を検証できる形で書く
title: "[M?] "
labels: ["task"]
body:
  - type: textarea
    id: goal
    attributes:
      label: 目的
      description: この作業で何ができるようになるか。利用者の視点で 1〜3 文
    validations: { required: true }
  - type: textarea
    id: acceptance
    attributes:
      label: 受け入れ基準
      description: 検証できる箇条書き。1 行 1 基準。確かめるテストを添える。設計書の「状態」の表（空・エラー・ローディング）を写す。「本 Issue では〜だけを置く」のような義務は、対象外ではなくここに書く
    validations: { required: true }
  - type: textarea
    id: out-of-scope
    attributes:
      label: 対象外
      description: この Issue でやらないこと。隣接する機能で混同しやすいもの
    validations: { required: true }
  - type: input
    id: spec
    attributes:
      label: 関連する仕様の節
    validations: { required: true }
  - type: textarea
    id: notes
    attributes:
      label: 補足
```

**`.github/pull_request_template.md`**:

```markdown
## 対応 Issue

<!-- 例: closes #12 -->

## 変更内容

<!-- 何を、なぜ。仕様書・設計書の節番号を添える -->

## 検証

- [ ] 〈検証コマンド〉が手元で通った（所要時間:   秒）
- [ ] 仕様書・設計書を更新した / 更新は不要（どちらかを残す）
- [ ] 差分に認証情報・個人情報・内部情報を含まない
- [ ] 受け入れ基準ごとのテストを書き、回帰テストは実装を 1 箇所壊して失敗を確かめた

実装の PR では、CLAUDE.md の「実装の PR を出す前の自己確認」を 1 つずつ残す（該当しない項目は「該当なし」と書く）。

## レビューしてほしい点

<!-- 判断を仰ぎたい点。なければ「特になし」 -->
```

### 7.7 H-4 依存更新・供給網・CI

**cooldown とインストールスクリプト**: 公開から 24 時間経っていない版を依存解決の対象にしない。依存のインストールスクリプトは既定で止め、必要なものだけを許可する。CI は `install --frozen-lockfile` だけを使う。pnpm なら `pnpm-workspace.yaml` に次のように書く。

```yaml
# 公開から 24 時間（1440 分）経っていない版は依存解決の対象にしない
minimumReleaseAge: 1440
# ビルドスクリプトの実行を許可する依存（許可を足すときは理由を PR に書く）
onlyBuiltDependencies:
  - lefthook
```

例外（`minimumReleaseAgeExclude`）は、理由を PR に書いたときだけ足す。

**`.github/dependabot.yml`**（週 1 回、cooldown 1 日、minor と patch を 1 つの PR にまとめる）:

```yaml
version: 2
updates:
  - package-ecosystem: npm
    directory: /
    schedule: { interval: weekly, day: monday, time: "09:00", timezone: Asia/Tokyo }
    cooldown: { default-days: 1 }
    groups:
      minor-and-patch:
        update-types: ["minor", "patch"]
    commit-message: { prefix: "依存更新" }
  - package-ecosystem: github-actions
    directory: /
    schedule: { interval: weekly, day: monday, time: "09:00", timezone: Asia/Tokyo }
    cooldown: { default-days: 1 }
    commit-message: { prefix: "依存更新" }
```

**`.github/workflows/ci.yml`**（アクションの版は、書く時点で各アクションのリリースを確かめる）:

```yaml
name: CI
on:
  pull_request:
  push:
    branches-ignore: [main]
jobs:
  verify:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v7
      - uses: pnpm/action-setup@v6   # 版は package.json の packageManager から読む（6 章）
      - uses: actions/setup-node@v7
        with:
          node-version-file: .node-version
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm verify            # 唯一の合格判定
      - run: pnpm exec playwright install --with-deps chromium
      - run: pnpm verify:e2e        # E2E は verify の後の別工程
      - if: failure()
        uses: actions/upload-artifact@v7
        with: { name: playwright-report, path: playwright-report/, retention-days: 7 }
```

### 7.8 H-4 秘密情報と個人情報

**`.github/workflows/secret-scan.yml`**（pull_request と push では変更範囲だけを、毎日と手動実行では全履歴を最新のルールで検査する。ブランチ保護の必須チェックにする）。

この例は、個人アカウントが持つリポジトリ向け。gitleaks-action v3 は、Organization が持つリポジトリでは `GITLEAKS_LICENSE`（gitleaks.io で取得し、リポジトリか Organization の Secret に置く）が必須で、ないと必須チェックが通らない。ライセンスの検証では、リポジトリ名と owner が外部のライセンス検証サービスに送られる（2026-12-25 確認: [gitleaks-action v3 の README](https://github.com/gitleaks/gitleaks-action/blob/v3/README.md)）。Organization のリポジトリでは、ライセンスを取得して設定するか、gitleaks の CLI をワークフローで直接実行するなどの別の検査方法にするかを、利用条件を確かめたうえで〈オーナー〉と決めること。

```yaml
name: Secret scan
on:
  pull_request:
  push:
  workflow_dispatch:
  schedule:
    - cron: "17 4 * * *"
permissions:
  contents: read
  pull-requests: read
jobs:
  gitleaks:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v7
        with: { fetch-depth: 0 }
      - uses: gitleaks/gitleaks-action@v3
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          GITLEAKS_VERSION: latest   # 未指定だと固定版のままで、ルールが更新されない
```

誤検知は `.gitleaks.toml` に fingerprint か正規表現で、理由つきで限定的に除外する。コメントアウトや文字列分割でごまかさない。

**`docs/security.md` に書くこと**:

- 入れてはいけないものと、代わりにどうするか:
  - 認証情報（API キー、トークン、パスワード、秘密鍵、接続文字列）
  - 個人情報（電話番号、住所、本名、第三者のメールアドレス）
  - 内部情報（社内のホスト名、内部 URL、IP アドレス、顧客名）
  - 実在の人物や業務のデータ、一時ファイル
- 入れないための仕組みの表: 書く前（エージェントの規則）、コミット時、push 時（GitHub の Push protection）、PR（gitleaks）、日次（全履歴の検査）、常時（GitHub の Secret scanning）。
- 入ってしまったときの手順: まず失効させる。次に取り除く。履歴の書き換えは〈オーナー〉が判断し、エージェントは行わない。最後に記録する。
- 認証情報は、アプリに渡すものと、CI の中だけで使うものを区別する。
  - アプリに渡すもの: 静的サイトでは、クライアントコードに入れた値や、ビルド時にクライアント用に展開した環境変数（Vite なら `VITE_` で始まるもの）は、成果物に埋め込まれて公開される。アプリが使う認証情報は、クライアントコードにも、クライアントに展開する環境変数にも置かない。必要になったら、サーバー側の保管の設計を仕様書に書くところから始める。
  - CI の中だけで使うもの: 検査や配布だけに使う CI の Secret（`GITHUB_TOKEN`、`GITLEAKS_LICENSE` など）は、クライアントに展開しない限り成果物には入らない。ワークフローの `env` や `with` でだけ渡し、ビルドの環境変数としてクライアントに展開しない。
- 例示の値は予約済みのもの（`example.com`、`192.0.2.0/24`、`user@example.com`）を使い、テストデータは架空にする。人は GitHub のハンドル名だけで書く。
- `.env`、鍵ファイル、`.npmrc`、`.netrc` は `.gitignore` に入れる。

### 7.9 H-4 ブランチ保護と自動レビュー

- ブランチ保護（GitHub の Rulesets）: main への直接 push を禁止し、PR を必須にし、CI（`verify`）と秘密情報の検査（`gitleaks`）を必須チェックにし、force push と削除を禁止する。これはリポジトリの設定なので〈オーナー〉に操作を頼み、効いていることを API で確かめて `docs/harness.md` に記録する。
- 自動レビュー（GitHub Copilot のコードレビューなど）: PR を作った直後に API で依頼する（リポジトリ設定の自動実行は遅れることがある）。月の利用枠があり、再依頼が実行されないことがある。そのときの扱い（指摘にすべて対応済みで、追加の push が指摘への対応だけなら CI 緑で進めてよい、など）を決めて書いておく。

### 7.10 H-5 計測

- 〈検証コマンド〉は手元で 2 分以内、CI は 5 分以内を目標にする。超えたら分割やキャッシュで短くする。遅いと検証が省かれ始めるので、速さを品質の要件として扱う。
- 1 Issue あたりの人の差し戻しは 2 回以内を目標にする。超えたら、受け入れ基準か CLAUDE.md の不足として、ハーネス側を直す。
- PR の「検証」に〈検証コマンド〉の所要時間を書き、マイルストーンの振り返りで集計して `docs/harness.md` に現在値を書き足す。

### 7.11 マイルストーン単位の進め方とマージの条件

M1 以降はマイルストーン（M）単位で進める。Issue と PR の粒度は変えない。

1 つの M の中では、PR が次をすべて満たすとき、人の判断を待たずにあなたがマージしてよい。

- CI が緑で、main とコンフリクトしない。
- 自動レビューの指摘にすべて対応し、解決済みにしてある。人のコメントに未返信のものがない。
- PR 本文の「レビューしてほしい点」に判断を仰ぐ事項がない（決めたことの共有だけなら可）。疑問点があるときはマージせず、人に確認する。
- 仕様書・設計書の変更を含む場合は、Issue の範囲内の修正（文言の不一致、Issue で決めた値への更新）に限る。仕様の方針を変える PR は人の確認を待つ。

M の外の依頼（UI の調整、不具合の修正など）は、人が「マージして」と言うまでマージしない。

M の最後の PR をマージしたら、次の M に着手する前に次を行う。

1. 振り返りを `docs/retrospective-m<番号>.md` に書き、PR にする（7.14 節）。
2. 人に動作確認を依頼し、次の M に着手してよいかを確認する。確認が取れるまで次の M の Issue に着手しない。
3. 実機での確認を依頼するときは、配布先への反映が終わってから依頼し、新しい版への切り替え方と、切り替わったことの見分け方を添える（PWA なら 8.3 節）。

作業のループ:

1. Issue の受け入れ基準を読む。曖昧なら Issue にコメントで質問し、推奨案を添える。
2. main から `feat/<issue 番号>-<要約>` を切る。別の PR の上に積まない（squash マージの後にベースを切り替えると、同じ内容の箇所で見かけ上のコンフリクトになる）。
3. 受け入れ基準ごとに、失敗するテストを先に書く。
4. 実装し、〈検証コマンド〉が通るまで直す。
5. 論理単位でコミットする。
6. PR を出し、PR のイベントを購読し、自動レビューを依頼する。
7. CI と自動レビューの指摘に対応する（7.13 節）。
8. 条件を満たせばマージする。人の差し戻しは「受け入れ基準か CLAUDE.md の不足」として扱い、必要なら両方を直す。

### 7.12 実装の PR を出す前の自己確認

7 つのマイルストーンの自動レビューと差し戻しから集めた項目。プロジェクトに合わないものは消し、振り返りのたびに足す。PR の「検証」に結果を残す（該当しない項目は「該当なし」）。

**範囲**

- Issue の「対象外」も読む。「本 Issue では〜だけを置く」のような義務は、受け入れ基準と同じに扱う。

**画面**

- 幅 360px で、上限いっぱいの空白のない文字列（長いタグ、長い URL など）を入れ、横スクロールが出ない（`scrollWidth` が幅と同じ）ことを測る。下限（1 文字、1 件）でも測る。英数字と CJK の両方で試す（CJK は折り返せるので、英数字のはみ出しを見逃す）。
- 新しく置いた・変えた操作要素（押せるものすべて）は 44px 以上。新しい色は、文字 4.5:1、非テキスト 3:1 以上を測る。既存の部品から写したクラスでも、新しい要素に付けば新しい色として測る。UI ライブラリの部品を初めて置くときは、全状態（通常・ホバー・フォーカス・エラー・無効・選択済み）と状態の組み合わせ（エラー中のフォーカスなど）を一度に測る。
- フォーカスの outline は消さずに透明にする（Tailwind なら `outline-none` ではなく `outline-hidden`）。強制カラーモード（`forced-colors: active`）では `box-shadow` のリングが消え、透明の outline だけが位置を示すため。
- アニメーションや transition が終わってから測る（途中の値を読むと 43px や透明なリングになる）。
- 設計書の寸法で位置をそろえたら、実ブラウザで要素の位置を測る。設計の前提の値（部品の間隔など）は、既存の部品から測って書く。
- ネイティブの部品（チェックボックスの中間など）は、状態ごとにライト・ダークのスクリーンショットの画素で測る（ブラウザが `accent-color` から描く色は状態で違う）。
- 要素を重ねる構造（リンクの `::after` をカード全体に広げる、など）は、重なる範囲を実ブラウザで格子状になぞり（`elementFromPoint`）、押せる場所を確かめる。1 点だけで確かめない。z-index を付けた子は、親に `isolate` がないと、ヘッダーや固定のボタンより前に出る。

**端末で分岐するライブラリ**

- iOS かどうか（`navigator.platform`）、Safari かどうか（UA）、ホーム画面アプリかどうか（`display-mode: standalone`）で分岐する処理は、E2E の Chromium の既定では一度も通らない。ライブラリのソースで分岐を探し、端末を装った E2E で再現する（8.4 節）。WebKit の挙動は再現できないので、実機での確認を人に依頼する。

**時刻・日付**

- 境界（0 時、年またぎ、西暦 100 年未満、端末のローカル日付）のテストを書く。

**アルゴリズムとイベントの順序**

- 関係するイベントの順序（書き込みの完了と購読の更新の前後、連打、確定・検証・保存の順）を列挙し、順序ごとにテストを書く。失敗の巻き戻しの経路でも、同じ順序を列挙する。
- React では、描画が確定してから `useEffect` が走るまでの間に、次の操作のイベントが届くことがある（負荷が高いとき）。effect がその描画の state で判定すると、間に入った操作の結果を古い判定で消す。effect の中では、判定に使う値が最新か（ref と比べるなど）を確かめる。テストでは、`useLayoutEffect` で操作を差し込むと、この順序を毎回作れる。
- 一時的な表示（エラー、ドラッグ中）が消えるべき経路（成功、取り消し、入力の変更）ごとにテストする。
- 入力以外の変化（時間の経過、幅の変更、タブの可視性、別のタブでの DB の変更）も列挙する。
- 完了を遅らせるテストダブルは、本物の副作用を呼んだ時点で、完了の通知だけを遅らせる（書き込みごと遅らせると、実際には起きない順序になる）。
- 確定後の非同期処理中の操作（キャンセル、Esc、再押下）と、中断された後の再操作も列挙する。
- 設計書どおりに書いたことは、正しさの根拠にならない。欠陥に気づいたら、同じ PR で設計書を直す。
- React の state の updater（`setState(fn)`）の中で、ref や外の値を書き換えない。StrictMode では二重に実行される。テストの描画は StrictMode で包む。

**入力部品の状態**

- `value` 以外の状態（`validity.badInput`、IME の `isComposing`）を扱う。空の `value` を空欄と同一視しない。IME の変換確定の Enter は、Safari では `isComposing: false`、`keyCode: 229` で届く。
- その状態は、要素が作り直されると消える。作り直される経路（別のリストや親へ移す、`key` が変わる、開閉で外れる、`cond ? <A /> : <B />` で部品の型を切り替える）を列挙し、消える前に検証するか、作り直さない構造にする。

**エラーの出し先**

- ドメインが返しうる検証エラーの `code` と path を列挙し、画面のどの欄に出すかを決めてから実装する。出す先のないエラーを無言で捨てない。

**ルーティング**

- ルートの param が変わっても、同じコンポーネントは再利用される。param ごとに作り直すもの（読み込みの初期値など）に `key` を付ける。

**ARIA と読み上げ**

- ライブラリが付ける ARIA 属性や読み上げの文言も〈言語〉にし、描画結果の属性をテストで確かめる。ライブラリが自動で付ける `id` や `aria-*` の連携を上書きしたら、参照元も向け直し、accessible name / description をテストで確かめる。
- `aria-live` で同じ文言を続けて出すときは、中の要素を作り直す（`key` を変える）。内容が変わらないと読まれない。

**フォーカス**

- キーボード操作の後のフォーカスの行き先と見え方を決めてテストする（メニューを閉じたらトリガーへ、確認ダイアログを開いたらダイアログへ、閉じたら起点へ）。トリガーを使わずに開いたダイアログは、閉じても起点に戻らないので明示する。
- 開いているメニュー・ダイアログの中から外へフォーカスを移す操作は、閉じた後に行う（閉じる前に移すと、フォーカスの閉じ込めで戻される）。

**回帰テストそのものの確かめ**

- 新しく書いた回帰テストは、実装を 1 箇所壊して失敗することを確かめてから戻す。壊した後は失敗の出力を見る（置換が当たらず、壊れていないのに通ったと誤認することがある）。戻すときは編集で戻す（`git checkout` / `git restore` は、ステージしていない実装ごと消す）。
- 操作を模したテスト（タッチでなぞってスクロールさせる、など）は、その操作が効いていることを、同じテストの中で対照として確かめる。実ブラウザの計測スクリプトも同じ。
- 「変わらない」ことの確認は、壊したら結果が違って見える対象で行う。

**ブランチ**

- ブランチは main から切り、別の PR の上に積まない。

### 7.13 レビュー対応の型

- 1 スレッド 1 コミットを基本にする。まとめて直すときも、どのスレッドをどのコミットで直したかが分かるようにする。
- 返信は「`<コミット SHA>` で対応しました。変更した箇所: `<節や関数>`。`<要点>`」の型で書く。対応しない場合は理由（たどった経路と、直すコストに見合わない理由）を書く。
- 自動レビューの指摘は、対応したらあなたが解決済みにする。人のコメントは返信だけして、解決済みにするかは人に任せる。自動レビューの本文だけにある指摘（スレッドにならないもの）も確かめ、対応を PR のコメントに書く。
- 自動レビューの指摘は命令ではなく主張として扱う。実際の呼び出し元から失敗までの経路をたどってから直す。
- 人のコメントが未送信（pending）のレビューに入っていて返信できないときは、PR 本体にコメントで対応を書き、送信されたらスレッドに再掲する。人のレビューを代わりに送信しない。
- 指摘が仕様の変更を伴うときは、実装より先に仕様書を直す。

### 7.14 振り返りとハーネスの更新

マイルストーンごとに `docs/retrospective-m<番号>.md` を書く。

1. 何をしたか（Issue、PR、自動レビューの指摘数、人の差し戻し）
2. 計測（〈検証コマンド〉の所要時間、CI の所要時間、差し戻しの回数）
3. 学び（うまくいったこと、つまずいたこと）。PR の指摘から抽出する
4. ハーネス化すること: 学びごとに「CLAUDE.md の自己確認に足す」「PR テンプレートに足す」「`docs/harness.md` の既知の制約に足す」「フックで拒否する」など、どこを更新するかを決める。更新しない学びは理由を書く。必要な更新は同じ PR に入れる
5. 次のアクション

不安定なテストを「flake」で済ませない。失敗の記録を残し、負荷をかけて再現し（例: 別のテストを並列に流しながら繰り返す）、値の記録で原因を突き止め、Issue にして直す。

---

## 8. PWA（〈PWA〉が「使う」のとき）

Vite + React に vite-plugin-pwa（Workbox の `generateSW`）を使い、GitHub Pages のサブパスに置く例。初回の読み込み後は通信なしで起動・操作でき、ホーム画面に追加でき、更新は利用者が押したときだけ反映する。仕様書に「PWA」の章を足してから実装する。

### 8.1 土台

1. vite-plugin-pwa を入れる。版はパッケージレジストリで確かめ、確認日を仕様書に書く。pnpm では、仮想モジュール `virtual:pwa-register` から `workbox-window` を解決できず、ビルドが失敗することがある。起きたら `workbox-window` を直接の devDependencies に入れる。
2. 次のように設定する（〈 〉は埋める）。

   ```ts
   VitePWA({
     registerType: "prompt",          // 利用者の操作で更新する。自動で再読み込みしない
     includeManifestIcons: false,     // public/ の画像は globPatterns で拾うので二重に登録しない
     manifest: {
       name: "〈アプリ名〉",
       short_name: "〈短い名前〉",
       description: "〈説明〉",
       lang: "〈言語コード〉",
       display: "standalone",
       start_url: "./",               // base に対する相対。配置先のサブパスが変わっても動く
       scope: "./",
       theme_color: "〈ライトの背景色〉",
       background_color: "〈ライトの背景色〉",
       icons: [
         { src: "icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
         { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
         { src: "icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
         { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
       ],
     },
     workbox: {
       globPatterns: ["**/*.{js,css,html,svg,png}"],
       // アプリの一部ではない静的ページがあれば、プリキャッシュとナビゲーションの差し替えから外す
       globIgnores: ["**/node_modules/**/*", "〈除外するディレクトリ〉/**"],
       navigateFallbackDenylist: [/\/〈除外するディレクトリ〉(?:[/?]|$)/],
       cleanupOutdatedCaches: true,   // 古い版のキャッシュは新しい SW の有効化時に消す
     },
     devOptions: { enabled: false },  // 開発サーバーでは SW を登録しない（古い SW が残って混乱するため）
   })
   ```

3. `index.html`: viewport に `viewport-fit=cover`、`theme-color` をライトとダークの 2 つ（`media="(prefers-color-scheme: light)"` / `dark`）、favicon の SVG、`apple-touch-icon`（180px、角丸なし。iOS が角を丸める）。
4. アイコンは、依存を増やさず Node.js のスクリプトで、favicon と同じ図柄の PNG を生成する。maskable は全面を塗り、重要な図柄は中央の「直径が短辺の 80% の円」（maskable の安全領域）に収める。中央 80% の四角に収めるだけでは、四角の角が円の外に出て、丸いマスクで欠ける。参考実装: [scripts/icons.mjs](https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/scripts/icons.mjs)（図柄を中央 80% の四角に縮める作りなので、円に収まるかは別に確かめること）
5. テーマ（ライト・ダーク・端末に合わせる）を持つなら、初回の描画のちらつきを防ぐため、`index.html` のインラインスクリプトで React より先に `dark` クラスを付ける。保存した設定の読み方は、アプリ本体と同じ判定にし、一致することをテストで確かめる。
6. E2E で確かめる: オフラインで再読み込みしても起動する、更新の通知が出て「再読み込み」で新しい版になる、除外したページがプリキャッシュされない。参考実装: [e2e/pwa.spec.ts](https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/e2e/pwa.spec.ts)

### 8.2 更新の通知

新しい Service Worker を検出したら、画面下部に消えない通知「新しいバージョンがあります」と「再読み込み」ボタンを出す。自動では再読み込みしない。

- `virtual:pwa-register/react` の `useRegisterSW` の `needRefresh` を見て、トースト（sonner など）を固定の id で出す（同じ更新で 2 回出さない）。表示時間は無限。
- ボタンは 44px にする。トーストのライブラリの既定の操作ボタンは小さいことがあるので、自前のボタンを渡す。
- 押したら、`registration.waiting` があれば `updateServiceWorker(true)`（skipWaiting → controllerchange → 再読み込み）。すでに有効化済み（編集中の離脱確認で再読み込みを取り消した後に、もう一度押した、など）なら skipWaiting は何も起こさないので、直接再読み込みする。
- 通知の状態は永続化しない。ルートのレイアウトから呼び、画面遷移をまたいで残す。
- テスト: 通知が出る、押すと更新される、取り消した後にもう一度押しても再読み込みされる。

```tsx
export function useAppUpdate() {
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW();
  useEffect(() => {
    if (!needRefresh) return;
    const reload = async () => {
      const registration = await navigator.serviceWorker?.getRegistration();
      if (registration?.waiting) await updateServiceWorker(true);
      else window.location.reload();
    };
    toast("新しいバージョンがあります", {
      id: "app-update",
      duration: Number.POSITIVE_INFINITY,
      action: <Button onClick={() => void reload()}>再読み込み</Button>,
    });
  }, [needRefresh, updateServiceWorker]);
}
```

### 8.3 実機での確認を依頼するとき

- 配布先への反映（デプロイのワークフローの完了）を確かめてから依頼する。公開中の成果物に変更が入っていることを、配信されている JS を取ってきて確かめると確実。
- 新しい版への切り替え方を書く: アプリを開くと更新の通知が出るので「再読み込み」を押す。押すまでは前の版のまま動く。出ないときは、アプリを一度閉じて開き直す。
- 切り替わったことの見分け方を書く: アプリのバージョン番号を PR ごとに上げないなら、目安にならない。今回の変更で見た目が変わる箇所を挙げる（なければ「再読み込みを押したこと」を目安にする）。
- 確かめてほしい操作を、端末ごと（iOS Safari、iOS のホーム画面アプリ、Android Chrome、PC）に番号つきで書く。

### 8.4 iOS のホーム画面アプリの落とし穴

出典のプロジェクトで実際に起きたこと。いずれも〈オーナー〉の実機で見つかり、Chromium の E2E の既定では再現しなかった。手元で WebKit を動かせないので、「原因」は Chromium で端末を装って再現できた経路で、実機での原因は推定を含む（推定の箇所はそう書いた）。

| 症状 | 原因（確かめた範囲） | 対処 |
| --- | --- | --- |
| ホーム画面アプリでだけ、スクロールした画面で、ボトムシート（vaul）の項目が実行されない | vaul は iOS のときだけ、シートを押している間にスクロールの固定を外して位置を戻し、離すと固定し直す。押している間にページが動き、わずかな指の移動が「下へスワイプ」と判定されてシートが閉じた | `repositionInputs={false}` で vaul の iOS 向けのスクロール処理を止め、スクロールの固定は Radix の Dialog に任せる |
| ボトムシートの項目で、文字やアイコンの上を押すと動かず、左右の真ん中なら動く | 項目は click でしか動かなかった。Chromium では、押している間に指が 20px 動くと click が出ず、同じ症状になった。iPhone ではもっと小さい移動で起きると推定した（実機の WebKit では未確認） | 指で押したときは、押したボタンの上で離したら実行する（pointerdown で pointerId を覚え、pointerup が要素の矩形の中なら実行。pointercancel で忘れる。1 回開くごとに 1 回だけ実行）。ボタンの pointerdown では `stopPropagation()` し、押し始めを vaul に渡さない（ボタンの上からシートのドラッグを始めない。`touch-action: none` だけでは止まらない）。シートの中身に `touch-action: none` を付け、ブラウザがスクロールを始めて pointercancel にしないようにする |
| 更新後に一覧からデータが 1 件消えた | 新しいフィールドのないレコードが、そのフィールドの索引で並べる読み出しから漏れた（全件を読む読み出しに変えると、実機でも戻った）。フィールドのないレコードができる経路として、DB の版を上げた後も前の版のタブが書き込めることを Chromium で再現した（9.1 節）。ただし実機では前の版のタブは開いておらず、iOS が裏に残した前の版のアプリか、WebKit の索引の取りこぼしと推定した（未確認） | 新しいフィールドの索引だけで一覧を読まない（全件を読んでから並べる）。フィールドのないレコードは既定の位置に出し、次の書き込みで値を補う |

ホーム画面アプリで使う部品を足すときは、次を行う。

1. 使うライブラリのソースで、iOS・Safari・standalone の分岐を探す（例: vaul の `isIOS()`、`usePreventScroll`）。
2. Playwright で `hasTouch: true` にし、`addInitScript` で `navigator.platform` を `"iPhone"`、`maxTouchPoints` を 5、`matchMedia('(display-mode: standalone)')` を一致にして装う。
3. タップは CDP の `Input.dispatchTouchEvent` で touchStart → touchMove（1px と 20px の 2 通り）→ touchEnd を送る。押したボタンの外まで動かして離したら実行しないことも確かめる。
4. スクロールを模すときは、対照として「シートがないときは、同じなぞり方でスクロールする」ことを同じテストで確かめる。なぞった後は慣性が止まるまで待つ（11 章）。
5. WebKit の挙動は再現できないので、反映後に実機での確認を人に依頼する（8.3 節）。

参考実装: [e2e/ios.spec.ts](https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/e2e/ios.spec.ts)（端末を装う E2E）、[src/components/ActionMenu.tsx](https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/src/components/ActionMenu.tsx)（ドロップダウンとボトムシートの切り替え、指で押したときの実行、押し始めを vaul に渡さない処理）

---

## 9. ローカルファーストのデータ保存と共有（〈データ共有〉が「使う」のとき）

サーバーを持たず、データは端末の IndexedDB に保存する。共有は JSON ファイルの書き出し・読み込みで行う。外部通信をしないので、認証情報も同期の仕組みも要らない。

### 9.1 永続化（IndexedDB と Dexie）

- Dexie で型付きのテーブルを定義し、UI は `dexie-react-hooks` の `useLiveQuery` で購読する（DB の変更が、別のタブも含めて画面に反映される）。DB を触るのはドメイン層だけにし、画面からは直接触らない。
- ID は `crypto.randomUUID()`。時刻は UTC の ISO 文字列、日付（期限など）は端末のローカル日付の文字列で持つ。
- マイグレーション: スキーマを変えるときは `db.version(n + 1).stores({...}).upgrade(tx => ...)` を足す。過去の `version(n)` の宣言は消さない。フィールドを足すときは upgrade で既定値を埋める。型を変えるときは、新しいフィールドに移してから古いフィールドを消す（2 段階）。
- 各版の固定データ（`db-v<n>.json`）をテスト用に置き、fake-indexeddb で「v<n> のデータを入れる → 最新の版で開く → 期待どおりに変換される」テストを必ず書く。
- 版を上げた後も、前の版のコード（開いたままのタブ、裏に残ったホーム画面アプリ）が新しい DB に書き込むことがある（Dexie 4 は、新しい版の DB を古い版のコードで開くと、版を指定せずに開き直す）。新しいフィールドがないレコードを想定し、そのフィールドの索引だけで一覧を読まない。2 つのタブで前後の版を開いて書き込む E2E で確かめる。
- 失敗の扱いを決める: 開けない（プライベートブラウズ、ストレージ無効、VersionError）なら全画面のエラーで原因と対処を示す。書けない（QuotaExceededError）なら操作を取り消してトーストを出す。読めないなら「再試行」を出す。
- 楽観更新（押したら先に画面を変え、保存の完了を待たない）を使うなら、設計書に手順を書き、7.12 節の「イベントの順序」を列挙してテストする。失敗したら購読値に戻すのではなく、DB を読み直す（同じ連打の中で成功した別の保存まで取り消して見えるため）。
- 設定（テーマなど）は localStorage に version つきの JSON で置き、読めない・壊れているときは既定値にする。

参考実装: [src/db/index.ts](https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/src/db/index.ts)、[src/db/migration.test.ts](https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/src/db/migration.test.ts)

### 9.2 書き出し・読み込みのファイル形式

仕様書に「書き出し・読み込みファイル仕様」の章を、データ設計書にスキーマと判定順序を書いてから実装する。

**形式**

- 拡張子 `.json`、UTF-8、`application/json`。
- 最上位は `{ "format": "<アプリ固有の識別子>", "version": <整数>, "exportedAt": "<ISO 8601>", "<中身>": {...} }`。`format` で「このアプリのファイルか」を、`version` で互換を判定する。
- 書き出さないもの: 端末ごとの値（id、作成日時、更新日時、並び順、チェック状態などの実行状態）。子要素の id も書かず、読み込み側で採番する。順序と親子関係はそのまま保つ。空の子要素も省略せずに `[]` と書く。
- ファイル名: `<接頭辞>-<タイトルを安全化>-<YYYYMMDD>.json`。安全化は、連続する空白を `_` 1 つにまとめてから、`\ / : * ? " < > |` と制御文字を `_` にし、先頭 50 コードポイントで切る。空か `_` だけなら `untitled`。日付は端末のローカル日付。

**読み込みの判定順序**（エラーは `code` を持つ判別共用体で返し、文言は画面側で引く）

0. ファイルサイズが上限を超えたら `NOT_EXPORT_FILE`。上限は、各フィールドが上限いっぱいのデータを自分で書き出したときの理論上の最大に、余裕を足した値にする。計算を設計書に書き、上限を書いた箇所をすべて同じ値にする。
1. `JSON.parse` に失敗したら `INVALID_JSON`。
2. オブジェクトでない、または `format` が違うなら `NOT_EXPORT_FILE`。
3. `version` が対応する版のどれでもないなら `UNSUPPORTED_VERSION`（未知の上位の版は拒否する）。
4. 古い版なら最新の版に変換する（変換では形を検査しない。次の手順で検証する）。
5. zod のスキーマで検証し、失敗したら `VALIDATION`（issues の配列）。zod の message は使わず、issue を `{ code, path, message }` に変換する関数を 1 つ置き、読み込みと入力欄の検証の両方で使う。code の対応（必須、長すぎる、多すぎる、URL が不正、日付が不正、型が違う）、path の末尾から〈言語〉のフィールド名への対応、画面での出し方（「項目 3 の URL: …」）を設計書に表で書く。zod の issue の code の名前は版で変わるので、使う版のドキュメントで確かめる。
6. 成功したらプレビュー（タイトル、タグ、項目）を見せ、「取り込む」で確定する。

**取り込み**

- 新しい id を採番し、実行状態を初期値（未完了）、作成日時と更新日時を現在時刻にして保存する。一覧の先頭に置く。
- 同じ名前のものがあっても上書きせず、常に新規に追加する。

**版の互換**

- フィールドを足すときは `version` を上げ、読み込み側は古い版を変換して受け入れる。書き出しは常に最新の版で書く。
- 想定より深い入れ子など、黙って捨てると情報が消えるものは、検証エラーで拒否する。

**テスト**

- 判定順序の各段、版の変換、書き出し → 読み込みの往復、上限ちょうど・上限 + 1、ファイル名の安全化（空白・制御文字・禁止文字・50 文字・空）。
- E2E で「書き出したファイルを読み込むと、実行状態のない新しいデータになる」を通す。ダウンロードのファイル名は、headless Chromium では日本語が化けることがあるので、E2E ではファイル名ではなく中身で確かめる。

参考実装: [src/domain/import.ts](https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/src/domain/import.ts)、[src/domain/schema.ts](https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/src/domain/schema.ts)

---

## 10. プラグインとスキル

### 10.1 使った Vite のプラグインと主な依存

出典のリポジトリで使った版（2026-12-25 時点の `package.json`）。最新ではないので、採用するときはパッケージレジストリで確かめる。

| 用途 | パッケージ | 版 | 要点 |
| --- | --- | --- | --- |
| PWA | vite-plugin-pwa / workbox-window | ^2.0.0 / 7.4.1 | 8.1 節 |
| React | @vitejs/plugin-react | ^6.3.1 | |
| CSS | tailwindcss / @tailwindcss/vite | ^4.3.5 | v4 は設定を CSS 側（`@import "tailwindcss"`、`@custom-variant dark`）で行い、`tailwind.config.ts` を持たない |
| UI 部品 | shadcn（CLI）、radix-ui、vaul、sonner、lucide-react | | 部品をソースとしてコピーし、自分のコードとして直す。既定のサイズや色がアクセシビリティの基準を満たさないことがあるので、置くたびに測る（7.12 節） |
| 並び替え | @dnd-kit/core / sortable / utilities | 6.3.1 / 10.0.0 / 3.2.2 | 読み上げの文言を〈言語〉にする |
| DB | dexie / dexie-react-hooks | ^4.4.7 / ^4.4.0 | 9.1 節 |
| 検証 | zod | ^4.6.7 | 9.2 節 |
| ルーティング | react-router | ^8.5.5 | GitHub Pages では `createHashRouter`（6 章） |
| テスト | vitest、@testing-library/*、jsdom、fake-indexeddb、@playwright/test | | 11 章の落とし穴 |
| lint / 整形 | @biomejs/biome | ^2.6.11 | 1 つのツールで lint と整形 |
| Git フック | lefthook | ^2.3.3 | 7.4 節 |

Claude Code のプラグイン（マーケットプレイスから入れるもの）は使っていない。必要な振る舞いは、リポジトリに置くフック（`.claude/hooks/`）とスキル（`.claude/skills/`）で足りた。リポジトリに置くと、クラウドのセッションでも同じ設定で動き、変更が PR でレビューされる。プラグインを足すときも、何を足したかと理由を `docs/harness.md` に書く。

### 10.2 スキル: 変更の説明を 1 枚の HTML にする（任意）

コード変更（差分、ブランチ、PR）の説明を、背景・直感・コード・5 問の小テストの 1 枚の HTML にまとめるスキル（`.claude/skills/explain-diff-html/SKILL.md`）。出典のリポジトリでは、公開の Gist（geoffreylitt、[explain-diff-html.md](https://gist.github.com/geoffreylitt/a29df1b5f9865506e8952488eac3d524)）を日本語に訳して入れた。

**ライセンスに注意**: この Gist にはライセンスの記載がない。出典のリポジトリでは、そのオーナーの判断で MIT ライセンスに沿って扱っているが、元の著作者による許諾を確かめたものではない。新しいプロジェクトで入れるときは、次の手順に従うこと。

1. Gist のライセンスと利用条件を確かめる。
2. ライセンスの記載がなく、元の著作者による許諾も確かめられないときは、複製・翻訳での導入を保留し、〈オーナー〉に判断を仰ぐ（許諾を取る、考え方を参考に自分で書き起こす、入れない、のどれにするか）。
3. 入れると決まったら、出典・版・取得日と、ライセンスの扱いとその根拠（記載か、許諾か、オーナーの判断か）を `SKILL.md` の末尾と `LICENSE` に書く。

入れる場合に、このプロジェクト向けに変えること:

- フロントマター: `name: explain-diff-html`、`description: コード変更（差分、ブランチ、PR）の詳しい説明を頼まれたときに使う。〈言語〉の説明を 1 枚の HTML にまとめる。`
- 構成: 背景（初学者向けの深い背景と、変更に直接関係する狭い背景）、直感（小さな例のデータと図）、コード（理解しやすい単位と順序）、小テスト（中程度の難しさの 5 問。押すと正誤と理由が出る多肢選択）。
- 形式: 〈言語〉で書く。CSS と JS を含む自己完結した 1 枚の HTML。節の見出しと目次を付け、タブは使わない。スマートフォンでも読めるようにし、`<html lang="…">` を付ける。外部の資源（CDN、Web フォント、外部の画像）を読み込まない。図は HTML で描き、ASCII の図は使わない。コードブロックは `<pre>` か `white-space: pre-wrap`。重要な概念は囲みにする。公開されるので、差分の外の秘密情報・個人情報を書かない。
- 置き場所: main から `docs/explain-diff-<slug>` を切り、`public/explain-diff/YYYY-MM-DD-<slug>.html` に置き、一覧 `public/explain-diff/index.html` の先頭に追加する。一覧とファイルの対応と、外部資源がないことを単体テストで確かめる。PWA なら、Service Worker の対象から外す（8.1 節）。
- 説明だけの PR（その HTML と一覧の更新だけで、ほかのファイルを含まないもの）は、CI 緑・自動レビュー対応済み・判断事項なしなら、エージェントがマージしてよい、と〈オーナー〉が決めてもよい。

---

## 11. 落とし穴（テスト環境とツール）

該当する技術を使うときは、`docs/harness.md` の「既知の制約」に写し、テストの準備に反映すること。

| 対象 | 症状 | 対処 |
| --- | --- | --- |
| Vitest（globals なし） | Testing Library の自動の後片付けが登録されず、前のテストの DOM が残る | テストの準備ファイルで `afterEach(cleanup)` を明示する |
| jsdom 31 | `matchMedia` を持ち、幅 1024px として判定する。狭い画面を既定にしたテストが崩れる | テストの準備で `window.matchMedia` を常に不一致を返す代わりに置き換え、広い幅は各テストで差し替える |
| jsdom 31 | `getComputedStyle` の結果が要素の変化に追従するようになり、Radix の Presence が閉じるアニメーションの `animationend` を待つ。jsdom はアニメーションを動かさないので、閉じたダイアログやシートが残る | テストの準備で `*, *::before, *::after { animation-name: none !important; }` のスタイルを置く |
| jsdom | ポインターキャプチャがなく、vaul が落ちる | `setPointerCapture` などを、何もしない代わりで置く |
| Vitest のフェイクタイマー | Dexie / fake-indexeddb の購読が完了せず、タイムアウトする | 時間の境界は DB を触らない純粋な関数で確かめ、画面のテストは実時間で挙動だけを見る |
| ライブラリが `useEffect` で付ける要素 | 全件を並列に流して負荷が高いと、描画の直後にはまだ付いていない | `waitFor` で待つ。ファイル単体ではなく全件で確かめる |
| E2E で保存を待つ | 楽観更新の表示は保存の前にも出る | 最後の書き込みの後にだけ現れる値（DB の中身など）を待つ |
| dnd-kit のキーボード | 持ち上げた後のキー入力を `setTimeout(0)` の後から受け付ける。読み上げを待ってすぐ矢印キーを送ると捨てられる | ページの中で `setTimeout(0)` を 1 回待ってから送る |
| headless Chromium のタッチ | `Input.synthesizeScrollGesture` ではスクロールしない | `Input.dispatchTouchEvent` で touchStart → touchMove（複数回）→ touchEnd を送る |
| headless Chromium のタッチ | なぞった後も慣性でスクロールが続き、負荷が高いと 300ms 待っても止まらない。止まる前に位置を戻すと、戻した後も動く | 決まった時間ではなく、続く 10 フレームで `scrollY` が変わらなくなるまで待つ。`--repeat-each` と `--workers 4` で負荷をかけて確かめる |
| headless Chromium のダウンロード | `download` 属性の日本語のファイル名が `download` になる | E2E は中身で確かめ、ファイル名は実機で見る |
| Playwright のブラウザ | ネットワークが閉じた環境ではダウンロードできない | 既存の Chromium のパスを設定（`launchOptions.executablePath`）で渡せるようにする。CI では `playwright install --with-deps chromium` で版をそろえる |
| React の effect と楽観更新 | 負荷が高いと、描画から effect までの間に次の操作が入り、effect が古い state で判定して、その操作の表示を消す（単体テストがまれに落ちる） | effect の中で、判定に使う値が最新か（ref と比べる）を確かめる。`useLayoutEffect` で操作を差し込むテストで再現する（7.12 節） |

参考実装: [src/test/setup.ts](https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/src/test/setup.ts)（テストの準備）

---

## 12. 参考実装の一覧（出典のリポジトリ）

本文だけで進められるように書いてあるが、実物を見たいときはこれらを読む。リンクは 2026-12-25 時点のコミット（`0f2026b`）に固定してある。最新は URL の `blob/<コミット>` を `blob/main` に替える。

| 内容 | URL |
| --- | --- |
| エージェント向けの約束事の実例 | <https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/CLAUDE.md> |
| ハーネスの構成・作業ループ・既知の制約 | <https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/docs/harness.md> |
| 秘密情報・個人情報の取り扱い | <https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/docs/security.md> |
| 禁止コマンドを拒否するフック | <https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/.claude/hooks/guard-bash.mjs> |
| 編集後に整形するフック | <https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/.claude/hooks/format.mjs> |
| デプロイのワークフロー（GitHub Pages） | <https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/.github/workflows/deploy.yml> |
| PWA の設定 | <https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/vite.config.ts> |
| アイコンの生成 | <https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/scripts/icons.mjs> |
| 更新の通知 | <https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/src/app/useAppUpdate.tsx> |
| DB とマイグレーションのテスト | <https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/src/db/index.ts>、<https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/src/db/migration.test.ts> |
| 読み込みの判定と検証スキーマ | <https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/src/domain/import.ts>、<https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/src/domain/schema.ts> |
| テストの準備 | <https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/src/test/setup.ts> |
| iOS のホーム画面アプリを装う E2E | <https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/e2e/ios.spec.ts> |
| PWA の E2E | <https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/e2e/pwa.spec.ts> |
| 振り返りの実例（学びごとに「ハーネスのどこを直すか」） | <https://github.com/Kuchitama/checklist/blob/0f2026b7e853f68fe1813e163691d5fff7557da8/docs/retrospective-m7.md> |
