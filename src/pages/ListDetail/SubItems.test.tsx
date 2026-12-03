/**
 * 詳細画面のサブ項目（Issue #89。画面設計書 3.2 節、5.4 節の 7、データ設計書 4.4 節）
 */
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { toggleItem } from "@/domain/checklists";
import type { Checklist } from "@/domain/types";
import { makeChecklist, makeItem, makeSubItem, makeWithSubItems } from "@/test/fixtures";
import { renderApp } from "@/test/render";

// 楽観更新の途中の状態を作るため、toggleItem だけ差し替えられるようにする（既定は本物を呼ぶ）
vi.mock("@/domain/checklists", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/domain/checklists")>();
  return { ...actual, toggleItem: vi.fn(actual.toggleItem) };
});

const SAVE_FAILED = "保存できませんでした。空き容量を確認してください";

async function openDetail(list: Checklist = makeWithSubItems("list")) {
  await db.checklists.put(list);
  const user = userEvent.setup();
  const result = renderApp(["/", "/lists/list"]);
  await screen.findByRole("checkbox", { name: "荷造り" });
  return { user, ...result };
}

const box = (name: string) => screen.getByRole("checkbox", { name }) as HTMLInputElement;
const subList = () => screen.getByRole("list", { name: "「荷造り」のサブ項目" });

/** with-sub-items の荷造り（w2）の子の状態を差し替えたリストを DB に書く（購読更新を起こす） */
async function writeChildren(checked: [boolean, boolean, boolean], updatedAt: string) {
  const base = makeWithSubItems("list");
  const parent = base.items[1];
  if (!parent) throw new Error("fixture が不正");
  const children = parent.children.map((c, i) =>
    checked[i]
      ? { ...c, checked: true, checkedAt: c.checkedAt ?? "2026-11-05T00:00:00.000Z" }
      : { ...c, checked: false, checkedAt: null },
  );
  const all = children.every((c) => c.checked);
  await db.checklists.put({
    ...base,
    updatedAt,
    items: [
      base.items[0] as Checklist["items"][number],
      {
        ...parent,
        children,
        checked: all,
        checkedAt: all ? "2026-11-05T00:00:00.000Z" : null,
      },
      base.items[2] as Checklist["items"][number],
    ],
  });
}

/** toggleItem を保留にし、呼び出しごとの完了・失敗を後から決められるようにする */
function holdToggles() {
  const calls: { resolve: () => void; reject: (e: unknown) => void }[] = [];
  vi.mocked(toggleItem).mockImplementation(
    () => new Promise<void>((resolve, reject) => calls.push({ resolve, reject })),
  );
  return calls;
}

describe("詳細画面のサブ項目", () => {
  afterEach(async () => {
    toast.dismiss();
    vi.restoreAllMocks();
    vi.mocked(toggleItem).mockClear();
    await db.checklists.clear();
  });

  it("サブ項目を親の直下に、親の名前を付けた入れ子のリストで出す。行の形は項目と同じ", async () => {
    const list = makeWithSubItems("list");
    const parent = list.items[1];
    if (!parent) throw new Error("fixture が不正");
    parent.children[1] = makeSubItem({
      id: "w2b",
      title: "寝室",
      note: "布団は圧縮袋",
      url: "https://example.com/bedroom",
      dueDate: "2999-12-31",
    });
    await openDetail(list);

    const items = screen.getByRole("list", { name: "項目" });
    const parentRow = within(items).getByRole("checkbox", { name: "荷造り" }).closest("li");
    expect(parentRow).toContainElement(subList());
    expect(within(subList()).getAllByRole("checkbox")).toHaveLength(3);
    expect(within(subList()).getByRole("checkbox", { name: "台所" })).toBeChecked();
    expect(within(subList()).getByRole("checkbox", { name: "台所" })).toHaveAccessibleDescription(
      /^完了 /,
    );
    const bedroom = within(subList()).getByRole("checkbox", { name: "寝室" });
    expect(bedroom).toHaveAccessibleDescription(/^布団は圧縮袋\s?期限 2999\/12\/31$/);
    expect(within(subList()).getByRole("link", { name: "「寝室」のリンクを開く" })).toHaveAttribute(
      "href",
      "https://example.com/bedroom",
    );
    // 子のない項目は入れ子のリストを持たない
    expect(screen.queryByRole("list", { name: "「転居届」のサブ項目" })).not.toBeInTheDocument();
  });

  it("親のチェックボックスは、子が一部チェックなら中間で、2 行目の先頭に子の 完了数 / 総数 を出す", async () => {
    await openDetail();

    const parent = box("荷造り");
    expect(parent).toBePartiallyChecked();
    expect(parent.indeterminate).toBe(true);
    expect(parent).not.toBeChecked();
    expect(parent).toHaveAccessibleDescription(/^1 \/ 3/);
    // ダークでは中間の箱を --ring にする（Chrome は中間の横線を白で描き、--primary の上では見えない。画面設計書 3.2 節）
    expect(parent).toHaveClass("dark:indeterminate:accent-ring");
    expect(screen.getByText("2 / 5")).toBeInTheDocument();
  });

  it.each([
    ["すべてチェック", [true, true, true] as const, true],
    ["チェックなし", [false, false, false] as const, false],
  ])("子が%sなら、親は中間ではない", async (_name, checked, expected) => {
    const list = makeWithSubItems("list");
    const parent = list.items[1];
    if (!parent) throw new Error("fixture が不正");
    parent.children = parent.children.map((c, i) => ({
      ...c,
      checked: checked[i] ?? false,
      checkedAt: checked[i] ? "2026-11-03T00:00:00.000Z" : null,
    }));
    parent.checked = expected;
    parent.checkedAt = expected ? "2026-11-03T00:00:00.000Z" : null;
    await openDetail(list);

    expect(box("荷造り").indeterminate).toBe(false);
    if (expected) {
      expect(box("荷造り")).toBeChecked();
      // 親の完了日時は子の完了日時の最大
      expect(box("荷造り")).toHaveAccessibleDescription(/^3 \/ 3\s?完了 /);
    } else {
      expect(box("荷造り")).not.toBeChecked();
      expect(box("荷造り")).toHaveAccessibleDescription("0 / 3");
    }
  });

  it("最後の子をチェックすると親がチェック済みになり、完了日時が出る", async () => {
    const { user } = await openDetail();

    await user.click(box("寝室"));
    await waitFor(() => expect(box("荷造り")).toHaveAccessibleDescription(/^2 \/ 3/));
    expect(box("荷造り")).toBePartiallyChecked();

    await user.click(box("書斎"));
    await waitFor(() => expect(box("荷造り")).toHaveAccessibleDescription(/^3 \/ 3\s?完了 /));
    expect(box("荷造り")).toBeChecked();
    expect(box("荷造り").indeterminate).toBe(false);
    expect(screen.getByText("4 / 5")).toBeInTheDocument();
    expect(toggleItem).toHaveBeenNthCalledWith(1, "list", "w2b", true);
    expect(toggleItem).toHaveBeenNthCalledWith(2, "list", "w2c", true);
  });

  it("中間の親を押すとすべての子がチェックされ、もう一度押すとすべて外れる", async () => {
    const { user } = await openDetail();

    await user.click(box("荷造り"));
    await waitFor(async () =>
      expect((await db.checklists.get("list"))?.items[1]?.checked).toBe(true),
    );
    expect(box("荷造り")).toBeChecked();
    for (const name of ["台所", "寝室", "書斎"]) expect(box(name)).toBeChecked();
    expect(toggleItem).toHaveBeenLastCalledWith("list", "w2", true);

    await user.click(box("荷造り"));
    await waitFor(async () =>
      expect((await db.checklists.get("list"))?.items[1]?.checked).toBe(false),
    );
    for (const name of ["荷造り", "台所", "寝室", "書斎"]) expect(box(name)).not.toBeChecked();
    expect(toggleItem).toHaveBeenLastCalledWith("list", "w2", false);
  });

  it("キーボード（Space）でも親を切り替えられる", async () => {
    const { user } = await openDetail();

    box("荷造り").focus();
    await user.keyboard(" ");

    await waitFor(() => expect(box("書斎")).toBeChecked());
    expect(box("荷造り")).toHaveFocus();
  });

  describe("楽観更新（画面設計書 5.4 節の 7）", () => {
    it("親を押した直後に子・親・進捗・すべて完了に反映する", async () => {
      holdToggles();
      const list = makeChecklist({
        id: "list",
        items: [
          makeItem({
            id: "p",
            title: "荷造り",
            children: [
              makeSubItem({ id: "c1", title: "台所" }),
              makeSubItem({ id: "c2", title: "寝室" }),
            ],
          }),
        ],
      });
      const { user } = await openDetail(list);

      await user.click(box("荷造り"));

      expect(box("台所")).toBeChecked();
      expect(box("寝室")).toBeChecked();
      expect(box("荷造り")).toBeChecked();
      expect(box("荷造り")).toHaveAccessibleDescription("2 / 2");
      expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
      expect(screen.getByText("すべて完了")).toBeInTheDocument();
    });

    it("親を押す → 保存の完了前に子を 1 つ外す: 親は中間になり、両方の保存の後も最後の操作の値を保つ", async () => {
      const calls = holdToggles();
      const { user } = await openDetail();

      await user.click(box("荷造り"));
      expect(box("荷造り")).toBeChecked();
      expect(screen.getByText("4 / 5")).toBeInTheDocument();

      await user.click(box("寝室"));
      expect(box("寝室")).not.toBeChecked();
      expect(box("荷造り")).toBePartiallyChecked();
      expect(box("荷造り")).toHaveAccessibleDescription(/^2 \/ 3/);
      expect(screen.getByText("3 / 5")).toBeInTheDocument();
      expect(toggleItem).toHaveBeenNthCalledWith(1, "list", "w2", true);
      expect(toggleItem).toHaveBeenNthCalledWith(2, "list", "w2b", false);

      // 親の保存が終わり、その購読更新（全部チェック）が届いても、寝室の保存が進行中なので寝室は外れたまま
      await act(async () => {
        await writeChildren([true, true, true], "2026-11-05T00:00:01.000Z");
        calls[0]?.resolve();
      });
      expect(box("寝室")).not.toBeChecked();
      expect(box("書斎")).toBeChecked();
      expect(box("荷造り")).toBePartiallyChecked();

      // 寝室の保存が終わり、最終値が届く
      await act(async () => {
        await writeChildren([true, false, true], "2026-11-05T00:00:02.000Z");
        calls[1]?.resolve();
      });
      await waitFor(() => expect(box("荷造り")).toBePartiallyChecked());
      expect(box("寝室")).not.toBeChecked();
      expect(box("書斎")).toBeChecked();
    });

    it("親を連打する: 最後に押した値を保ち、途中の購読更新で戻らない", async () => {
      const calls = holdToggles();
      const { user } = await openDetail();

      await user.click(box("荷造り"));
      await user.click(box("荷造り"));
      expect(box("荷造り")).not.toBeChecked();
      expect(box("荷造り").indeterminate).toBe(false);
      for (const name of ["台所", "寝室", "書斎"]) expect(box(name)).not.toBeChecked();
      expect(toggleItem).toHaveBeenNthCalledWith(1, "list", "w2", true);
      expect(toggleItem).toHaveBeenNthCalledWith(2, "list", "w2", false);

      await act(async () => {
        await writeChildren([true, true, true], "2026-11-05T00:00:01.000Z");
        calls[0]?.resolve();
      });
      for (const name of ["荷造り", "台所", "寝室", "書斎"]) expect(box(name)).not.toBeChecked();

      await act(async () => {
        await writeChildren([false, false, false], "2026-11-05T00:00:02.000Z");
        calls[1]?.resolve();
      });
      await waitFor(() => expect(box("台所")).not.toBeChecked());
      expect(box("荷造り")).toHaveAccessibleDescription("0 / 3");
    });

    it("親の保存が失敗すると、子がすべて DB の値に戻り、トーストは 1 回だけ出る", async () => {
      const calls = holdToggles();
      const error = vi.spyOn(toast, "error");
      const { user } = await openDetail();

      await user.click(box("荷造り"));
      expect(box("書斎")).toBeChecked();

      await act(async () => {
        calls[0]?.reject(new DOMException("容量不足", "QuotaExceededError"));
      });

      expect(await screen.findByText(SAVE_FAILED)).toBeInTheDocument();
      await waitFor(() => expect(box("書斎")).not.toBeChecked());
      expect(box("台所")).toBeChecked();
      expect(box("寝室")).not.toBeChecked();
      expect(box("荷造り")).toBePartiallyChecked();
      expect(screen.getByText("2 / 5")).toBeInTheDocument();
      expect(error).toHaveBeenCalledTimes(1);
    });

    it("2 つの行の保存が同時に失敗しても、どちらも DB の値に戻る（StrictMode で state の更新が二重に実行されても）", async () => {
      const calls = holdToggles();
      const { user } = await openDetail();

      await user.click(box("寝室"));
      await user.click(box("鍵の返却"));
      expect(box("寝室")).toBeChecked();
      expect(box("鍵の返却")).toBeChecked();

      // 同じ tick で 2 つの失敗を返す。2 つ目の state の更新は 1 つ目の後に積まれ、StrictMode では二重に実行される
      await act(async () => {
        calls[0]?.reject(new DOMException("容量不足", "QuotaExceededError"));
        calls[1]?.reject(new DOMException("容量不足", "QuotaExceededError"));
      });

      await waitFor(() => expect(box("寝室")).not.toBeChecked());
      expect(box("鍵の返却")).not.toBeChecked();
      expect(screen.getByText("2 / 5")).toBeInTheDocument();
    });

    it("保存の完了が購読の更新より先に届いても、子と親は巻き戻らない", async () => {
      vi.mocked(toggleItem).mockResolvedValueOnce(undefined);
      const { user } = await openDetail();

      await user.click(box("荷造り"));
      await act(async () => {});

      expect(box("荷造り")).toBeChecked();
      for (const name of ["台所", "寝室", "書斎"]) expect(box(name)).toBeChecked();

      await act(async () => {
        await writeChildren([true, true, true], "2026-11-05T00:00:01.000Z");
      });
      await waitFor(() => expect(box("荷造り")).toHaveAccessibleDescription(/^3 \/ 3\s?完了 /));
      for (const name of ["台所", "寝室", "書斎"]) expect(box(name)).toBeChecked();
    });

    it("購読の更新が保存の完了より先に届いても、表示は変わらない", async () => {
      const calls = holdToggles();
      const { user } = await openDetail();

      await user.click(box("荷造り"));
      await act(async () => {
        await writeChildren([true, true, true], "2026-11-05T00:00:01.000Z");
      });
      expect(box("荷造り")).toBeChecked();

      await act(async () => {
        calls[0]?.resolve();
      });
      await waitFor(() => expect(box("荷造り")).toHaveAccessibleDescription(/^3 \/ 3\s?完了 /));
      for (const name of ["台所", "寝室", "書斎"]) expect(box(name)).toBeChecked();
    });
  });
});
