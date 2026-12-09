import { expect, test } from "@playwright/test";
import { backToIndex, createList } from "./helpers";

/**
 * 一覧のカードは、タイトルのリンクの ::after をカード全体に広げて、どこを押しても詳細へ進む（画面設計書 3.1 節）。
 * 重なりは jsdom では描かれないので、実ブラウザで確かめる（PR #113）
 */
test("カードの「⋯」以外のどこを押しても、そのリストの詳細へ進む", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("まだチェックリストがありません")).toBeVisible();
  await createList(page, "前のリスト", ["項目"]);
  await backToIndex(page);
  await createList(page, "リリース手順", ["CI を確認", "タグを打つ"], ["仕事"]);
  await backToIndex(page);

  const card = page.getByRole("listitem").filter({ hasText: "リリース手順" });
  const link = card.getByRole("link", { name: "リリース手順" });
  const menu = card.getByRole("button", { name: "リリース手順 の操作" });
  await expect(menu).toBeVisible();

  // カードの中（枠線を含む）を 8px 間隔でなぞり、「⋯」の上以外はすべてタイトルのリンクに当たることを確かめる
  const hits = await card.evaluate((li) => {
    const box = li.firstElementChild?.getBoundingClientRect();
    if (!box) throw new Error("カードがありません");
    const misses: string[] = [];
    let linkHits = 0;
    let menuHits = 0;
    const menuButton = li.querySelector('button[aria-label="リリース手順 の操作"]');
    const radius = Number.parseFloat(
      getComputedStyle(li.firstElementChild as Element).borderTopLeftRadius,
    );
    for (let y = box.top + 0.5; y < box.bottom; y += 8) {
      for (let x = box.left + 0.5; x < box.right; x += 8) {
        // 角の丸み（rounded-lg の 8px）の外は、見た目もカードの外なので数えない
        const dx = Math.max(box.left + radius - x, x - (box.right - radius), 0);
        const dy = Math.max(box.top + radius - y, y - (box.bottom - radius), 0);
        if (dx * dx + dy * dy > radius * radius) continue;
        const hit = document.elementFromPoint(x, y);
        // ボタンの丸めた角の外側は、ボタンを包む要素に当たる（同じ大きさで、ほかの丸いボタンと同じ）
        if (hit && menuButton && (menuButton.contains(hit) || hit === menuButton.parentElement))
          menuHits++;
        else if (hit?.closest("a")?.textContent === "リリース手順") linkHits++;
        else misses.push(`${Math.round(x)},${Math.round(y)} ${hit?.tagName} ${hit?.className}`);
      }
    }
    return { misses, linkHits, menuHits };
  });
  expect(hits.misses).toEqual([]);
  expect(hits.linkHits).toBeGreaterThan(0);
  expect(hits.menuHits).toBeGreaterThan(0);

  // 進捗バー・タグ・「更新」の行の上を実際に押しても詳細へ進む。上にリンクが重なっているので、
  // locator.click() は要素が隠れているとして押さないため、座標をマウスで押す
  for (const target of [
    card.getByRole("progressbar", { name: "進捗" }),
    card.getByText("仕事"),
    card.getByText(/^更新 /),
  ]) {
    const box = await target.boundingBox();
    if (!box) throw new Error("押す先が表示されていません");
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByRole("heading", { level: 1, name: "リリース手順" })).toBeVisible();
    await backToIndex(page);
  }
  await expect(link).toBeVisible();
});
