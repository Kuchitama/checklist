import { expect, type Page, test } from "@playwright/test";

/**
 * iOS のホーム画面に追加したアプリ（standalone）での、ボトムシートの操作メニュー。
 * vaul は iOS のときだけ、シートを押している間はスクロールの固定を外し（元の位置へ戻す）、離すと固定し直す（先頭へ戻す）。
 * Safari のタブでは vaul が body を固定するので動かないが、standalone では body を固定しないため、
 * スクロールした画面でシートの項目を押すと押している間にページが動き、指がわずかに動いただけで
 * 「下へスワイプした」と判定されてシートが閉じ、項目の操作が実行されなかった。
 * WebKit はこの環境にないので、Chromium で iOS と standalone を装い、指の 1px の移動を CDP のタッチで送る。
 */
test.use({ hasTouch: true });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    // vaul の isIOS() は navigator.platform と maxTouchPoints で判定する
    Object.defineProperty(Navigator.prototype, "platform", { get: () => "iPhone" });
    Object.defineProperty(Navigator.prototype, "maxTouchPoints", { get: () => 5 });
    const matchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query: string) =>
      query.includes("display-mode: standalone")
        ? ({
            matches: true,
            media: query,
            onchange: null,
            addEventListener: () => {},
            removeEventListener: () => {},
            addListener: () => {},
            removeListener: () => {},
            dispatchEvent: () => false,
          } as MediaQueryList)
        : matchMedia(query);
  });
  await page.goto("/#/lists/new");
  await expect(page.getByRole("heading", { level: 1, name: "新しいリスト" })).toBeVisible();
});

/** ボトムシートの項目を、押してから 1px 動かして離す（実機の指のタップと同じく、わずかに動く） */
async function tapWithJitter(page: Page, name: string): Promise<void> {
  const button = page.getByRole("dialog").getByRole("button", { name });
  // 開くアニメーションの間は vaul がドラッグを受け付けないので、終わってから押す
  await page.waitForTimeout(600);
  const box = await button.boundingBox();
  if (!box) throw new Error(`${name} が見えない`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + 1 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

test("スクロールした編集画面で、ボトムシートの「サブ項目を追加」「1 段下げる」を指で押すと実行される", async ({
  page,
}) => {
  await page.getByRole("textbox", { name: /タイトル/ }).fill("引っ越し準備");
  // 画面がスクロールするまで項目を足す
  for (let i = 1; i <= 8; i++) {
    await page.getByRole("button", { name: "項目を追加" }).click();
    await page.getByRole("textbox", { name: `項目 ${i}`, exact: true }).fill(`部屋 ${i}`);
  }
  await page.getByRole("button", { name: "項目 8 の操作", exact: true }).scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);

  await page.getByRole("button", { name: "項目 8 の操作", exact: true }).tap();
  await tapWithJitter(page, "1 段下げる");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "項目 7 のサブ項目 1" })).toHaveValue("部屋 8");

  await page.getByRole("button", { name: "項目 7 の操作", exact: true }).tap();
  await tapWithJitter(page, "サブ項目を追加");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "項目 7 のサブ項目 2" })).toHaveValue("");
});

test("スクロールした編集画面で、サブ項目のボトムシートの「1 段上げる」を指で押すと実行される", async ({
  page,
}) => {
  await page.getByRole("textbox", { name: /タイトル/ }).fill("引っ越し準備");
  for (let i = 1; i <= 8; i++) {
    await page.getByRole("button", { name: "項目を追加" }).click();
    await page.getByRole("textbox", { name: `項目 ${i}`, exact: true }).fill(`部屋 ${i}`);
  }
  await page.getByRole("button", { name: "項目 8 の操作", exact: true }).scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "項目 8 の操作", exact: true }).tap();
  await tapWithJitter(page, "1 段下げる");
  await expect(page.getByRole("textbox", { name: "項目 7 のサブ項目 1" })).toHaveValue("部屋 8");
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);

  await page.getByRole("button", { name: "項目 7 のサブ項目 1 の操作", exact: true }).tap();
  await tapWithJitter(page, "1 段上げる");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "項目 8", exact: true })).toHaveValue("部屋 8");
});

/** 画面の右端を指で下へなぞる（ページを上へスクロールする操作）。なぞる前と後の scrollY を返す */
async function swipeDown(page: Page): Promise<[number, number]> {
  const before = await page.evaluate(() => window.scrollY);
  const cdp = await page.context().newCDPSession(page);
  // 項目の行（並び替えのつまみ）にかからない右端の余白をなぞる
  const x = 352;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: 150 }] });
  for (let step = 1; step <= 10; step++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y: 150 + step * 20 }],
    });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
  await page.waitForTimeout(300);
  return [before, await page.evaluate(() => window.scrollY)];
}

test("ボトムシートを開いている間は背後をタッチでスクロールしても動かず、キャンセルで閉じた後も元の位置のまま", async ({
  page,
}) => {
  await page.getByRole("textbox", { name: /タイトル/ }).fill("引っ越し準備");
  for (let i = 1; i <= 8; i++) {
    await page.getByRole("button", { name: "項目を追加" }).click();
  }
  const trigger = page.getByRole("button", { name: "項目 4 の操作", exact: true });
  await trigger.scrollIntoViewIfNeeded();
  // シートがなければ、同じなぞり方でページがスクロールする（なぞり方が効いていることの確認）
  const [start, scrolled] = await swipeDown(page);
  expect(start).toBeGreaterThan(0);
  expect(scrolled).toBeLessThan(start);
  await page.evaluate((y) => window.scrollTo(0, y), start);

  await trigger.tap();
  await expect(page.getByRole("dialog")).toBeVisible();
  // 開くアニメーションが終わってからなぞる
  await page.waitForTimeout(600);
  expect(await swipeDown(page)).toEqual([start, start]);

  await page.getByRole("dialog").getByRole("button", { name: "キャンセル" }).tap();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(start);
});

test("スクロールした一覧で、カードのボトムシートの「上へ移動」を指で押すと実行され、保存される（M7）", async ({
  page,
}) => {
  // 画面がスクロールするまでリストを置く。一覧を開いてアプリに DB を作らせてから直接書き、開き直す
  // （編集画面は DB を開かないので、先に開くと空の DB ができてしまう）
  await page.goto("/#/");
  await expect(page.getByText("まだチェックリストがありません")).toBeVisible();
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("checklist");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction("checklists", "readwrite");
    for (let i = 1; i <= 8; i++) {
      tx.objectStore("checklists").put({
        id: `list-${i}`,
        title: `リスト ${i}`,
        description: "",
        tags: [],
        items: [],
        position: i - 1,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      });
    }
    await new Promise((resolve) => {
      tx.oncomplete = resolve;
    });
    db.close();
  });
  await page.reload();
  const titles = page.getByRole("list", { name: "チェックリスト一覧" }).getByRole("heading");
  await expect(titles).toHaveCount(8);
  const trigger = page.getByRole("button", { name: "リスト 8 の操作" });
  await trigger.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);

  await trigger.tap();
  await tapWithJitter(page, "上へ移動");

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(titles.nth(6)).toHaveText("リスト 8");
  await expect(titles.nth(7)).toHaveText("リスト 7");
  // 保存の完了（DB の position）を待ってから、開き直しても保たれることを確かめる
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const request = indexedDB.open("checklist");
            request.onsuccess = () => {
              const get = request.result
                .transaction("checklists")
                .objectStore("checklists")
                .get("list-8");
              get.onsuccess = () => {
                resolve(get.result.position);
                request.result.close();
              };
            };
          }),
      ),
    )
    .toBe(6);
  await page.reload();
  await expect(titles.nth(6)).toHaveText("リスト 8");
});
