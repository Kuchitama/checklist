import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { backToIndex, cardTitles, chooseAction, createList, storedOrder } from "./helpers";

/**
 * 要件定義書 3 章のユースケースを、ビルド済みの成果物と実ブラウザで通す（仕様書 10 章、Issue #68）。
 * テストごとに新しいブラウザコンテキストなので、IndexedDB は空から始まる。
 */
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("まだチェックリストがありません")).toBeVisible();
});

test("US-1: 手順書を作り、全項目をチェックして「すべて完了」にし、リセットして次回に備える", async ({
  page,
}) => {
  await createList(page, "リリース手順", ["CI を確認", "タグを打つ", "告知を出す"]);
  await expect(page).toHaveURL(/#\/lists\/[0-9a-f-]+$/);
  await expect(page.getByText("0 / 3")).toBeVisible();

  for (const name of ["CI を確認", "タグを打つ", "告知を出す"]) {
    await page.getByRole("checkbox", { name }).check();
  }
  await expect(page.getByText("すべて完了")).toBeVisible();
  await expect(page.getByText("3 / 3")).toBeVisible();

  await chooseAction(page, "リセット");
  const dialog = page.getByRole("alertdialog", { name: "すべてのチェックを外しますか？" });
  await dialog.getByRole("button", { name: "リセット" }).click();

  await expect(page.getByText("0 / 3")).toBeVisible();
  await expect(page.getByText("すべて完了")).toHaveCount(0);
  for (const name of ["CI を確認", "タグを打つ", "告知を出す"]) {
    await expect(page.getByRole("checkbox", { name })).not.toBeChecked();
  }
});

test("US-4 / US-5: 手順書を書き出し、そのファイルを読み込むと、チェック状態のない新しいリストになる", async ({
  page,
}) => {
  await createList(page, "引っ越し手順", ["転出届", "電気の停止"]);
  await page.getByRole("checkbox", { name: "転出届" }).check();
  await expect(page.getByText("1 / 2")).toBeVisible();

  // 書き出し（ダウンロードしたファイルの中身を使う。日本語のファイル名は headless では確かめられない。docs/harness.md 5 章）
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    chooseAction(page, "書き出し"),
  ]);
  await expect(page.getByText("ファイルを書き出しました")).toBeVisible();
  const path = await download.path();
  expect(path).not.toBeNull();
  const exported = JSON.parse(await readFile(path as string, "utf8")) as {
    version: number;
    checklist: { title: string; items: { title: string; children: unknown[] }[] };
  };
  // 書き出しは常に version 2（M6。データ設計書 5.1 節）。サブ項目のない項目も children: [] を持つ
  expect(exported.version).toBe(2);
  expect(exported.checklist.title).toBe("引っ越し手順");
  expect(exported.checklist.items.map((i) => [i.title, i.children])).toEqual([
    ["転出届", []],
    ["電気の停止", []],
  ]);

  // 元のリストを削除してから読み込む（共有された側のブラウザを想定）
  await chooseAction(page, "削除");
  await page
    .getByRole("alertdialog", { name: "「引っ越し手順」を削除しますか？" })
    .getByRole("button", { name: "削除" })
    .click();
  await expect(page.getByText("まだチェックリストがありません")).toBeVisible();

  await page.getByRole("link", { name: "ファイルを読み込む" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "ファイルを読み込む" })).toBeVisible();
  await page.getByLabel("ファイルを選択").setInputFiles({
    name: "export.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(exported)),
  });
  await expect(page.getByRole("heading", { name: "引っ越し手順" })).toBeVisible();
  await expect(page.getByText("項目 2 件")).toBeVisible();
  await expect(page.getByText("チェック状態はすべて未完了で取り込まれます")).toBeVisible();
  await page.getByRole("button", { name: "取り込む" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "引っ越し手順" })).toBeVisible();
  await expect(page.getByText("「引っ越し手順」を取り込みました")).toBeVisible();
  await expect(page.getByText("0 / 2")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "転出届" })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: "電気の停止" })).not.toBeChecked();
});

test("US-6: 既存のリストを複製し、一部を変えた別バージョンを作る。元のリストは変わらない", async ({
  page,
}) => {
  await createList(page, "出張の持ち物", ["充電器", "名刺"]);
  await page.getByRole("checkbox", { name: "充電器" }).check();
  await expect(page.getByText("1 / 2")).toBeVisible();

  await chooseAction(page, "複製");
  await expect(
    page.getByRole("heading", { level: 1, name: "出張の持ち物 のコピー" }),
  ).toBeVisible();
  await expect(page.getByText("「出張の持ち物 のコピー」を複製しました")).toBeVisible();
  await expect(page.getByText("0 / 2")).toBeVisible();

  // 複製を編集しても元は変わらない
  await page.getByRole("link", { name: "編集" }).click();
  await page.getByRole("textbox", { name: /タイトル/ }).fill("海外出張の持ち物");
  await page.getByRole("button", { name: "項目を追加" }).click();
  await page.getByRole("textbox", { name: "項目 3" }).fill("パスポート");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "海外出張の持ち物" })).toBeVisible();
  await expect(page.getByText("0 / 3")).toBeVisible();

  await backToIndex(page);
  const cards = page.getByRole("list", { name: "チェックリスト一覧" }).getByRole("listitem");
  await expect(cards).toHaveCount(2);
  await page
    .getByRole("link", { name: /出張の持ち物/ })
    .filter({ hasNotText: "海外" })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "出張の持ち物" })).toBeVisible();
  await expect(page.getByText("1 / 2")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "充電器" })).toBeChecked();
});

test("US-7: 増えたリストから、タグで絞り込み、キーワードで検索して目的のものを探す", async ({
  page,
}) => {
  const lists: [string, string[], string[]][] = [
    ["リリース手順", ["CI を確認"], ["仕事"]],
    ["旅行の持ち物", ["パスポート", "充電器"], ["家", "旅行"]],
    ["大掃除", ["換気扇", "窓"], ["家"]],
  ];
  for (const [title, items, tags] of lists) {
    await createList(page, title, items, tags);
    await backToIndex(page);
  }
  const cards = page.getByRole("list", { name: "チェックリスト一覧" }).getByRole("listitem");
  await expect(cards).toHaveCount(3);

  // タグ「家」で 2 件
  const group = page.getByRole("group", { name: "タグで絞り込む" });
  await group.getByRole("button", { name: "家" }).click();
  await expect(group.getByRole("button", { name: "家" })).toHaveAttribute("aria-pressed", "true");
  await expect(cards).toHaveCount(2);

  // さらに項目名「パスポート」で 1 件
  const box = page.getByRole("searchbox", { name: "検索" });
  await box.fill("パスポート");
  await expect(cards).toHaveCount(1);
  await expect(page.getByRole("link", { name: /旅行の持ち物/ })).toBeVisible();

  // 一致しなければ案内
  await box.fill("存在しない語");
  await expect(page.getByText("「存在しない語」に一致するリストはありません")).toBeVisible();

  // クリアとタグの解除で 3 件に戻り、大文字小文字を区別せずに探せる
  await page.getByRole("button", { name: "検索をクリア" }).click();
  await group.getByRole("button", { name: "家" }).click();
  await expect(cards).toHaveCount(3);
  await box.fill("ci");
  await expect(cards).toHaveCount(1);
  await page.getByRole("link", { name: /リリース手順/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "リリース手順" })).toBeVisible();
});

/** 編集画面の行の「⋯」メニュー（幅 360px ではボトムシート）から操作を選ぶ */
async function chooseRowAction(page: Page, row: string, action: string): Promise<void> {
  await page.getByRole("button", { name: `${row} の操作`, exact: true }).click();
  await page
    .getByRole("dialog", { name: `${row} の操作` })
    .getByRole("button", { name: action })
    .click();
}

test("US-8: 「荷造り」の下に部屋ごとのサブ項目を置き、すべて終わると「荷造り」も完了になる", async ({
  page,
}) => {
  await page.getByRole("link", { name: "新規作成" }).first().click();
  await page.getByRole("textbox", { name: /タイトル/ }).fill("引っ越し準備");
  await page.getByRole("button", { name: "項目を追加" }).click();
  await page.getByRole("textbox", { name: "項目 1", exact: true }).fill("荷造り");
  // 「サブ項目を追加」で 1 つ目、タイトルの Enter で 2 つ目を作る
  await chooseRowAction(page, "項目 1", "サブ項目を追加");
  await expect(page.getByRole("textbox", { name: "項目 1 のサブ項目 1" })).toBeFocused();
  await page.keyboard.type("台所");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "項目 1 のサブ項目 2" })).toBeFocused();
  await page.keyboard.type("寝室");
  // 項目として足した行を「1 段下げる」で 3 つ目のサブ項目にする
  await page.getByRole("button", { name: "項目を追加" }).click();
  await page.getByRole("textbox", { name: "項目 2", exact: true }).fill("書斎");
  await chooseRowAction(page, "項目 2", "1 段下げる");
  await expect(page.getByRole("textbox", { name: "項目 1 のサブ項目 3" })).toHaveValue("書斎");
  await page.getByRole("button", { name: "項目を追加" }).click();
  await page.getByRole("textbox", { name: "項目 2", exact: true }).fill("鍵の返却");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "引っ越し準備" })).toBeVisible();

  // 進捗はサブ項目と、サブ項目を持たない項目だけを数える（4 件）
  const parent = page.getByRole("checkbox", { name: "荷造り" });
  const rooms = page.getByRole("list", { name: "「荷造り」のサブ項目" });
  await expect(rooms.getByRole("checkbox")).toHaveCount(3);
  await expect(page.getByText("0 / 4")).toBeVisible();

  await rooms.getByRole("checkbox", { name: "台所" }).check();
  await expect(page.getByText("1 / 4")).toBeVisible();
  await expect(parent).not.toBeChecked();
  expect(await parent.evaluate((box: HTMLInputElement) => box.indeterminate)).toBe(true);
  await rooms.getByRole("checkbox", { name: "寝室" }).check();
  await rooms.getByRole("checkbox", { name: "書斎" }).check();
  // 最後の部屋で「荷造り」もチェック済みになる
  await expect(parent).toBeChecked();
  expect(await parent.evaluate((box: HTMLInputElement) => box.indeterminate)).toBe(false);
  await expect(page.getByText("3 / 4")).toBeVisible();
  await expect(page.getByText("3 / 3")).toBeVisible();

  // 親を外すと子がすべて外れる
  await parent.uncheck();
  await expect(page.getByText("0 / 4")).toBeVisible();
  for (const name of ["台所", "寝室", "書斎"]) {
    await expect(rooms.getByRole("checkbox", { name })).not.toBeChecked();
  }

  // 親を押すと子がそろってチェックされ、リセットで全部外れる
  await parent.check();
  await page.getByRole("checkbox", { name: "鍵の返却" }).check();
  await expect(page.getByText("すべて完了")).toBeVisible();
  await chooseAction(page, "リセット");
  await page
    .getByRole("alertdialog", { name: "すべてのチェックを外しますか？" })
    .getByRole("button", { name: "リセット" })
    .click();
  await expect(page.getByText("0 / 4")).toBeVisible();
  await expect(parent).not.toBeChecked();
  for (const name of ["台所", "寝室", "書斎"]) {
    await expect(rooms.getByRole("checkbox", { name })).not.toBeChecked();
  }
});

test("US-8 / US-4 / US-5: サブ項目を持つリストを書き出して読み込むと、親子関係を保ち未完了で取り込まれる", async ({
  page,
}) => {
  await createList(page, "引っ越し準備", ["荷造り", "鍵の返却"]);
  await page.getByRole("link", { name: "編集" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "リストを編集" })).toBeVisible();
  await chooseRowAction(page, "項目 1", "サブ項目を追加");
  await page.keyboard.type("台所");
  await page.keyboard.press("Enter");
  await page.keyboard.type("寝室");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "引っ越し準備" })).toBeVisible();
  await page.getByRole("checkbox", { name: "台所" }).check();
  await expect(page.getByText("1 / 3")).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    chooseAction(page, "書き出し"),
  ]);
  const path = await download.path();
  expect(path).not.toBeNull();
  const exported = JSON.parse(await readFile(path as string, "utf8")) as {
    checklist: { items: { title: string; children: { title: string }[] }[] };
  };
  expect(exported.checklist.items.map((i) => [i.title, i.children.map((c) => c.title)])).toEqual([
    ["荷造り", ["台所", "寝室"]],
    ["鍵の返却", []],
  ]);

  await chooseAction(page, "削除");
  await page
    .getByRole("alertdialog", { name: "「引っ越し準備」を削除しますか？" })
    .getByRole("button", { name: "削除" })
    .click();
  await expect(page.getByText("まだチェックリストがありません")).toBeVisible();

  await page.getByRole("link", { name: "ファイルを読み込む" }).click();
  await page.getByLabel("ファイルを選択").setInputFiles({
    name: "export.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(exported)),
  });
  // 項目数はサブ項目を含む。プレビューでもサブ項目を親の下に出す
  await expect(page.getByText("項目 4 件")).toBeVisible();
  await expect(page.getByRole("list", { name: "荷造り のサブ項目" })).toContainText("寝室");
  await page.getByRole("button", { name: "取り込む" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "引っ越し準備" })).toBeVisible();
  await expect(page.getByText("0 / 3")).toBeVisible();
  const rooms = page.getByRole("list", { name: "「荷造り」のサブ項目" });
  await expect(rooms.getByRole("checkbox")).toHaveCount(2);
  for (const name of ["台所", "寝室"]) {
    await expect(rooms.getByRole("checkbox", { name })).not.toBeChecked();
  }
});

test("US-9: 毎朝使う「朝のルーティン」を一覧の先頭に動かす。チェックしても、他のリストを編集しても、並べた順のまま", async ({
  page,
}) => {
  const titles = cardTitles(page);
  // 新しいリストは先頭に出る
  await createList(page, "朝のルーティン", ["歯を磨く", "水を飲む"]);
  await backToIndex(page);
  await createList(page, "リリース手順", ["CI を確認"]);
  await backToIndex(page);
  await createList(page, "旅行の持ち物", ["充電器"]);
  await backToIndex(page);
  await expect(titles).toHaveText(["旅行の持ち物", "リリース手順", "朝のルーティン"]);

  // カードのメニューの「上へ移動」で先頭へ（幅 360px ではボトムシート）
  for (let i = 0; i < 2; i++) {
    await page.getByRole("button", { name: "朝のルーティン の操作" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "上へ移動" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await expect(titles).toHaveText(["朝のルーティン", "旅行の持ち物", "リリース手順"]);
  // 表示は保存の前に変わるので、DB の並びを待ってから開き直す
  await expect
    .poll(() => storedOrder(page))
    .toEqual(["朝のルーティン", "旅行の持ち物", "リリース手順"]);
  await page.reload();
  await expect(titles).toHaveText(["朝のルーティン", "旅行の持ち物", "リリース手順"]);

  // 項目をチェックしても並びは変わらない（更新日時は変わる）。先頭のリストだけでなく、
  // 末尾のリストをチェックしても先頭へ上がらない
  await page.getByRole("link", { name: "朝のルーティン" }).click();
  await page.getByRole("checkbox", { name: "歯を磨く" }).check();
  await expect(page.getByText("1 / 2")).toBeVisible();
  await backToIndex(page);
  await page.getByRole("link", { name: "リリース手順" }).click();
  await page.getByRole("checkbox", { name: "CI を確認" }).check();
  await expect(page.getByText("すべて完了")).toBeVisible();
  await backToIndex(page);
  await expect(titles).toHaveText(["朝のルーティン", "旅行の持ち物", "リリース手順"]);

  // 他のリストを編集して保存しても並びは変わらない
  await page.getByRole("link", { name: "旅行の持ち物" }).click();
  await page.getByRole("link", { name: "編集" }).click();
  await page.getByRole("button", { name: "項目を追加" }).click();
  await page.getByRole("textbox", { name: "項目 2" }).fill("パスポート");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByText("0 / 2")).toBeVisible();
  await backToIndex(page);
  await expect(titles).toHaveText(["朝のルーティン", "旅行の持ち物", "リリース手順"]);
  await page.reload();
  await expect(titles).toHaveText(["朝のルーティン", "旅行の持ち物", "リリース手順"]);
});

test("US-9: キーボードでハンドルを Space → ↑ → Space と操作して並び替え、開き直しても保たれる", async ({
  page,
}) => {
  const titles = cardTitles(page);
  for (const title of ["朝のルーティン", "リリース手順", "旅行の持ち物"]) {
    await createList(page, title, ["項目"]);
    await backToIndex(page);
  }
  await expect(titles).toHaveText(["旅行の持ち物", "リリース手順", "朝のルーティン"]);

  await page.getByRole("button", { name: "朝のルーティン を並び替え" }).focus();
  await page.keyboard.press("Space");
  const status = page.getByRole("status", { name: "リストの並び替え" });
  await expect(status).toHaveText("リスト 3 を持ち上げました");
  // dnd-kit は持ち上げた後のキー入力を setTimeout(0) で受け付け始める（読み上げはそれより前に出る）。
  // 直後に押すと矢印キーが捨てられるので、ページの中で同じ setTimeout(0) を 1 回待ち、受け付けが始まってから押す
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)));
  await page.keyboard.press("ArrowUp");
  await expect(status).toHaveText("リスト 3 を 2 番目に移動しました");
  await page.keyboard.press("Space");
  await expect(status).toHaveText("リスト 3 を 2 番目に置きました");
  await expect(titles).toHaveText(["旅行の持ち物", "朝のルーティン", "リリース手順"]);
  await expect(page.getByRole("button", { name: "朝のルーティン を並び替え" })).toBeFocused();

  await expect
    .poll(() => storedOrder(page))
    .toEqual(["旅行の持ち物", "朝のルーティン", "リリース手順"]);
  await page.reload();
  await expect(titles).toHaveText(["旅行の持ち物", "朝のルーティン", "リリース手順"]);
});

test("US-9: 検索中はハンドルと「⋯」を消して案内を出し、検索を消すと戻る", async ({ page }) => {
  for (const title of ["朝のルーティン", "リリース手順"]) {
    await createList(page, title, ["項目"]);
    await backToIndex(page);
  }
  const handles = page.getByRole("button", { name: / を並び替え$/ });
  const menus = page.getByRole("button", { name: / の操作$/ });
  const hint = page.getByText("検索・絞り込み中は並び替えできません");
  await expect(handles).toHaveCount(2);
  await expect(menus).toHaveCount(2);
  await expect(hint).toHaveCount(0);

  await page.getByRole("searchbox").fill("朝");
  await expect(cardTitles(page)).toHaveText(["朝のルーティン"]);
  await expect(handles).toHaveCount(0);
  await expect(menus).toHaveCount(0);
  await expect(hint).toBeVisible();

  await page.getByRole("searchbox").fill("");
  await expect(cardTitles(page)).toHaveText(["リリース手順", "朝のルーティン"]);
  await expect(handles).toHaveCount(2);
  await expect(menus).toHaveCount(2);
  await expect(hint).toHaveCount(0);
});

test("US-9: 複製したリストと読み込んだリストは先頭に出る", async ({ page }) => {
  const titles = cardTitles(page);
  for (const title of ["朝のルーティン", "リリース手順"]) {
    await createList(page, title, ["項目"]);
    await backToIndex(page);
  }
  await expect(titles).toHaveText(["リリース手順", "朝のルーティン"]);

  // 先頭でないリストを複製する
  await page.getByRole("link", { name: "朝のルーティン" }).click();
  await chooseAction(page, "複製");
  await expect(
    page.getByRole("heading", { level: 1, name: "朝のルーティン のコピー" }),
  ).toBeVisible();
  await backToIndex(page);
  await expect(titles).toHaveText(["朝のルーティン のコピー", "リリース手順", "朝のルーティン"]);

  await page.getByRole("link", { name: "読み込み" }).click();
  await page.getByLabel("ファイルを選択").setInputFiles({
    name: "export.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        format: "checklist-export",
        version: 2,
        exportedAt: "2026-12-01T03:00:00.000Z",
        checklist: {
          title: "旅行の持ち物",
          description: "",
          tags: [],
          items: [{ title: "充電器", note: "", url: null, dueDate: null, children: [] }],
        },
      }),
    ),
  });
  await page.getByRole("button", { name: "取り込む" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "旅行の持ち物" })).toBeVisible();
  await backToIndex(page);
  await expect(titles).toHaveText([
    "旅行の持ち物",
    "朝のルーティン のコピー",
    "リリース手順",
    "朝のルーティン",
  ]);
});
