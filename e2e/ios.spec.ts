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
