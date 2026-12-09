/**
 * 一覧のカードをドラッグで並び替える（要件 FR-08、画面設計書 3.1 節、3.3 節、5.5 節、8 章。Issue #106）。
 * jsdom ではポインタのドラッグを再現できないので、キーボード（Space → ↑↓ → Space）で確かめる。
 * マウスとタッチは実ブラウザで確かめる
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { moveChecklist } from "@/domain/checklists";
import { makeChecklist } from "@/test/fixtures";
import { renderApp } from "@/test/render";

// 保存の完了を止められるようにする（既定は本物を呼ぶ）
vi.mock("@/domain/checklists", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/domain/checklists")>();
  return { ...actual, moveChecklist: vi.fn(actual.moveChecklist) };
});

const UPDATED = "2026-10-01T00:00:00.000Z";
const CARD_HEIGHT = 120;

/** 朝のルーティン → リリース手順 → 旅行の持ち物 の順に置く */
const seed = () =>
  db.checklists.bulkPut([
    makeChecklist({
      id: "a",
      title: "朝のルーティン",
      tags: ["習慣"],
      position: 0,
      updatedAt: UPDATED,
    }),
    makeChecklist({
      id: "b",
      title: "リリース手順",
      tags: ["仕事"],
      position: 1,
      updatedAt: UPDATED,
    }),
    makeChecklist({
      id: "c",
      title: "旅行の持ち物",
      tags: ["家"],
      position: 2,
      updatedAt: UPDATED,
    }),
  ]);

const list = () => screen.getByRole("list", { name: "チェックリスト一覧" });
const titles = () =>
  within(list())
    .getAllByRole("heading", { level: 2 })
    .map((h) => h.textContent);
const handle = (title: string) => screen.getByRole("button", { name: `${title} を並び替え` });
const handles = () => screen.queryAllByRole("button", { name: / を並び替え$/ });
const status = () => screen.getByRole("status", { name: "リストの並び替え" });
const positions = async () =>
  (await db.checklists.orderBy("position").toArray()).map((c) => c.id).join("");

async function open() {
  const user = userEvent.setup();
  const view = renderApp("/");
  await screen.findByRole("list", { name: "チェックリスト一覧" });
  return { user, ...view };
}

/**
 * jsdom は要素の位置をすべて 0 で返すため、dnd-kit がカードの上下関係を判定できない。
 * 一覧のカード（li の直下の要素）だけ、並び順から縦に並んだ位置を返すようにする
 */
beforeEach(() => {
  const original = HTMLElement.prototype.getBoundingClientRect;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    const item = this.parentElement;
    const inIndex = item?.parentElement?.getAttribute("aria-label") === "チェックリスト一覧";
    if (!item || item.tagName !== "LI" || !inIndex) return original.call(this);
    const top = Array.from(item.parentElement?.children ?? []).indexOf(item) * CARD_HEIGHT;
    return {
      x: 0,
      y: top,
      top,
      left: 0,
      width: 320,
      height: CARD_HEIGHT,
      right: 320,
      bottom: top + CARD_HEIGHT,
      toJSON: () => ({}),
    } as DOMRect;
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.mocked(moveChecklist).mockClear();
  await db.checklists.clear();
});

describe("ドラッグハンドル（画面設計書 3.1 節、8 章）", () => {
  it("カードの左端にハンドルを置き、名前・役割・操作説明が日本語。44px のボタン", async () => {
    await seed();
    await open();

    expect(handles()).toHaveLength(3);
    const first = handle("朝のルーティン");
    expect(first).toHaveAttribute("aria-roledescription", "並び替えできるリスト");
    // dnd-kit は操作説明の要素を useEffect でマウントする（描画の次のコミット）ので、結び付くまで待つ
    await waitFor(() =>
      expect(first).toHaveAccessibleDescription(
        "並び替えるには、Space を押してリストを持ち上げ、上下の矢印キーで動かし、もう一度 Space を押して置きます。Esc で取り消します。",
      ),
    );
    // size="icon" は 44px（size-11）。タッチの長押しでスクロールが始まらないよう touch-none
    expect(first).toHaveClass("size-11", "touch-none");
    // ハンドルはリンクの外にあり、リンクの ::after より上に重ねる
    const card = first.closest("li")?.firstElementChild as HTMLElement;
    expect(card.firstElementChild).toContainElement(first);
    expect(card.firstElementChild).toHaveClass("relative", "z-10");
    expect(screen.getByRole("link", { name: "朝のルーティン" })).not.toContainElement(first);
  });

  it("Tab の順は、ハンドル → タイトルのリンク → 「⋯」", async () => {
    await seed();
    const { user } = await open();

    handle("朝のルーティン").focus();
    await user.tab();
    expect(screen.getByRole("link", { name: "朝のルーティン" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "朝のルーティン の操作" })).toHaveFocus();
    await user.tab();
    expect(handle("リリース手順")).toHaveFocus();
  });
});

describe("キーボードでのドラッグ（画面設計書 3.3 節）", () => {
  it("Space → ↓ → Space で動かすと、並びが変わって保存され、位置を日本語で読み上げる。「更新」は変わらない", async () => {
    await seed();
    const { user } = await open();
    const updated = within(list()).getAllByText(/^更新 /)[0]?.textContent;

    handle("朝のルーティン").focus();
    await user.keyboard("[Space]");
    await waitFor(() => expect(status()).toHaveTextContent("リスト 1 を持ち上げました"));
    await user.keyboard("[ArrowDown]");
    await waitFor(() => expect(status()).toHaveTextContent("リスト 1 を 2 番目に移動しました"));
    await user.keyboard("[Space]");

    await waitFor(() =>
      expect(titles()).toEqual(["リリース手順", "朝のルーティン", "旅行の持ち物"]),
    );
    expect(status()).toHaveTextContent("リスト 1 を 2 番目に置きました");
    expect(moveChecklist).toHaveBeenCalledTimes(1);
    expect(moveChecklist).toHaveBeenCalledWith("a", 1);
    await waitFor(async () => expect(await positions()).toBe("bac"));
    const moved = await db.checklists.get("a");
    expect(moved?.updatedAt).toBe(UPDATED);
    expect(within(list()).getAllByText(/^更新 /)[1]).toHaveTextContent(updated ?? "");
    // メニューの結果の読み上げ（「リストの操作」）には流さない（二重に読まない）
    expect(screen.getByRole("status", { name: "リストの操作" })).toHaveTextContent("");
  });

  it("↑ で上へ動かせる。置いた後もフォーカスは動かしたカードのハンドルにある", async () => {
    await seed();
    const { user } = await open();

    handle("旅行の持ち物").focus();
    await user.keyboard("[Space][ArrowUp][ArrowUp][Space]");

    await waitFor(() =>
      expect(titles()).toEqual(["旅行の持ち物", "朝のルーティン", "リリース手順"]),
    );
    expect(moveChecklist).toHaveBeenCalledWith("c", 0);
    await waitFor(() => expect(handle("旅行の持ち物")).toHaveFocus());
    await waitFor(async () => expect(await positions()).toBe("cab"));
  });

  it("下へ動かしても、置いた後のフォーカスは動かしたカードのハンドルにある", async () => {
    await seed();
    const { user } = await open();

    handle("朝のルーティン").focus();
    await user.keyboard("[Space][ArrowDown][ArrowDown][Space]");

    await waitFor(() =>
      expect(titles()).toEqual(["リリース手順", "旅行の持ち物", "朝のルーティン"]),
    );
    await waitFor(() => expect(handle("朝のルーティン")).toHaveFocus());
  });

  it("Esc で取り消すと、並びも DB も変わらず、取り消しを読み上げる", async () => {
    await seed();
    const { user } = await open();

    handle("朝のルーティン").focus();
    await user.keyboard("[Space][ArrowDown]");
    await waitFor(() => expect(status()).toHaveTextContent("リスト 1 を 2 番目に移動しました"));
    await user.keyboard("[Escape]");

    await waitFor(() => expect(status()).toHaveTextContent("並び替えを取り消しました"));
    expect(titles()).toEqual(["朝のルーティン", "リリース手順", "旅行の持ち物"]);
    expect(moveChecklist).not.toHaveBeenCalled();
    expect(await positions()).toBe("abc");
  });

  it("元の位置に置いたら保存しない", async () => {
    await seed();
    const { user } = await open();

    handle("リリース手順").focus();
    await user.keyboard("[Space][ArrowDown][ArrowUp][Space]");

    await waitFor(() => expect(status()).toHaveTextContent("リスト 2 を元の位置に置きました"));
    expect(titles()).toEqual(["朝のルーティン", "リリース手順", "旅行の持ち物"]);
    expect(moveChecklist).not.toHaveBeenCalled();
  });
});

describe("メニューと楽観更新を共有する（画面設計書 5.5 節）", () => {
  /**
   * 次の 1 回の保存の完了を止める。DB への書き込みは呼んだ時点で行い（rw トランザクションは呼んだ順に実行される。
   * データ設計書 3.2 節）、完了の通知だけを解放まで遅らせる
   */
  function holdNextSave() {
    let release!: () => void;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const actual = vi.mocked(moveChecklist).getMockImplementation();
    vi.mocked(moveChecklist).mockImplementationOnce(async (id, toIndex) => {
      await actual?.(id, toIndex);
      await released;
    });
    return release;
  }

  it("メニューで動かした保存の完了前にドラッグしても、最後の操作の並びになる", async () => {
    await seed();
    const { user } = await open();
    const release = holdNextSave();

    // メニューで「朝のルーティン」を下へ（リリース手順, 朝のルーティン, 旅行の持ち物）
    await user.click(screen.getByRole("button", { name: "朝のルーティン の操作" }));
    await user.click(await screen.findByRole("button", { name: "下へ移動" }));
    await waitFor(() =>
      expect(titles()).toEqual(["リリース手順", "朝のルーティン", "旅行の持ち物"]),
    );

    // 保存の完了前に、ドラッグで「旅行の持ち物」を先頭へ
    handle("旅行の持ち物").focus();
    await user.keyboard("[Space][ArrowUp][ArrowUp][Space]");
    await waitFor(() =>
      expect(titles()).toEqual(["旅行の持ち物", "リリース手順", "朝のルーティン"]),
    );
    expect(moveChecklist).toHaveBeenLastCalledWith("c", 0);

    release();
    await waitFor(async () => expect(await positions()).toBe("cba"));
    await waitFor(() =>
      expect(titles()).toEqual(["旅行の持ち物", "リリース手順", "朝のルーティン"]),
    );
  });

  it("ドラッグで動かした保存の完了前にメニューで動かしても、最後の操作の並びになる", async () => {
    await seed();
    const { user } = await open();
    const release = holdNextSave();

    // ドラッグで「旅行の持ち物」を先頭へ（旅行の持ち物, 朝のルーティン, リリース手順）
    handle("旅行の持ち物").focus();
    await user.keyboard("[Space][ArrowUp][ArrowUp][Space]");
    await waitFor(() =>
      expect(titles()).toEqual(["旅行の持ち物", "朝のルーティン", "リリース手順"]),
    );

    // 保存の完了前に、メニューで「リリース手順」を上へ
    await user.click(screen.getByRole("button", { name: "リリース手順 の操作" }));
    await user.click(await screen.findByRole("button", { name: "上へ移動" }));
    await waitFor(() =>
      expect(titles()).toEqual(["旅行の持ち物", "リリース手順", "朝のルーティン"]),
    );
    expect(moveChecklist).toHaveBeenLastCalledWith("b", 1);

    release();
    await waitFor(async () => expect(await positions()).toBe("cba"));
    await waitFor(() =>
      expect(titles()).toEqual(["旅行の持ち物", "リリース手順", "朝のルーティン"]),
    );
  });
});

describe("ハンドルを出さないとき（画面設計書 3.1 節）", () => {
  it("検索語を入れるとハンドルを消して内容を左に詰め、検索を消すと戻る", async () => {
    await seed();
    const { user } = await open();

    await user.type(screen.getByRole("searchbox"), "朝");
    expect(handles()).toHaveLength(0);
    // ハンドルの場所を空けない: カードの最初の子が内容の列（タイトル）
    const card = (await screen.findByRole("link", { name: "朝のルーティン" })).closest("li")
      ?.firstElementChild as HTMLElement;
    expect(card.firstElementChild).toContainElement(
      within(card).getByRole("heading", { level: 2 }),
    );

    await user.clear(screen.getByRole("searchbox"));
    await waitFor(() => expect(handles()).toHaveLength(3));
  });

  it("タグを選んでいる間はハンドルを出さない", async () => {
    await seed();
    const { user } = await open();

    await user.click(screen.getByRole("button", { name: "仕事" }));
    await waitFor(() => expect(titles()).toEqual(["リリース手順"]));
    expect(handles()).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "仕事" }));
    await waitFor(() => expect(handles()).toHaveLength(3));
  });

  it("リストが 1 件から 2 件に増えてハンドルが出ても、カードを作り直さない（フォーカスを失わない）", async () => {
    await db.checklists.put(makeChecklist({ id: "a", title: "朝のルーティン", position: 0 }));
    await open();
    const link = screen.getByRole("link", { name: "朝のルーティン" });
    link.focus();

    // 別のタブでリストを作った
    await db.checklists.put(makeChecklist({ id: "b", title: "リリース手順", position: -1 }));
    await waitFor(() => expect(handles()).toHaveLength(2));
    expect(screen.getByRole("link", { name: "朝のルーティン" })).toBe(link);
    expect(link).toHaveFocus();
  });

  it("リストが 1 件だけならハンドルを出さない", async () => {
    await db.checklists.put(makeChecklist({ id: "a", title: "朝のルーティン", position: 0 }));
    await open();

    expect(handles()).toHaveLength(0);
    const card = screen
      .getByRole("link", { name: "朝のルーティン" })
      .closest("li")?.firstElementChild;
    expect(card?.firstElementChild).toContainElement(screen.getByRole("heading", { level: 2 }));
  });
});
