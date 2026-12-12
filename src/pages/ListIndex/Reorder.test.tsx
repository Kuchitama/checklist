/**
 * 一覧のカードのメニューで上下に移動する（要件 FR-08、画面設計書 3.1 節、5.5 節、8 章。Issue #105）
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { listChecklists, searchChecklists } from "@/domain/checklists";
import { makeChecklist } from "@/test/fixtures";
import { renderApp } from "@/test/render";

// 検索結果の購読を止められるようにする（既定は本物を呼ぶ）
vi.mock("@/domain/checklists", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/domain/checklists")>();
  return { ...actual, searchChecklists: vi.fn(actual.searchChecklists) };
});

const UPDATED = "2026-10-01T00:00:00.000Z";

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

const titles = () =>
  within(screen.getByRole("list", { name: "チェックリスト一覧" }))
    .getAllByRole("heading", { level: 2 })
    .map((h) => h.textContent);

const menuButton = (title: string) => screen.getByRole("button", { name: `${title} の操作` });
const menuButtons = () => screen.queryAllByRole("button", { name: / の操作$/ });
const status = () => screen.getByRole("status", { name: "リストの操作" });
const HINT = "検索・絞り込み中は並び替えできません";

async function open() {
  const user = userEvent.setup();
  const view = renderApp("/");
  await screen.findByRole("list", { name: "チェックリスト一覧" });
  return { user, ...view };
}

/** 幅 640px 以上（ドロップダウン）にする */
function wide() {
  const original = window.matchMedia;
  window.matchMedia = (query: string) =>
    ({ ...original(query), matches: query === "(min-width: 640px)" }) as MediaQueryList;
  return () => {
    window.matchMedia = original;
  };
}

afterEach(async () => {
  vi.restoreAllMocks();
  await db.checklists.clear();
});

describe("カードの構造（画面設計書 3.1 節）", () => {
  it("タイトルが詳細へのリンクで、メニューのボタンはリンクの外にある。リンクを押すと詳細へ、メニューを押しても進まない", async () => {
    await seed();
    const { user, router } = await open();

    const link = screen.getByRole("link", { name: "リリース手順" });
    const button = menuButton("リリース手順");
    expect(link).not.toContainElement(button);
    expect(within(link).queryByRole("button")).not.toBeInTheDocument();
    // メニューはリンクの ::after より上に重ねる。重なりはカードの中に閉じ（isolate）、
    // スクロールしてもヘッダーや右下の固定ボタンより前に出ない（jsdom は重なりを描かないので実ブラウザでも確かめた）
    expect(button.parentElement).toHaveClass("relative", "z-10");
    expect(link.closest("li")?.firstElementChild).toHaveClass("isolate");
    // リンクの ::after は後に描かれる進捗バーより上に重ねる（カードのどこを押しても進むことは e2e/card.spec.ts）
    expect(link).toHaveClass("after:z-1", "after:-inset-px");

    await user.click(button);
    expect(await screen.findByRole("dialog", { name: "リリース手順 の操作" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/");
    await user.click(screen.getByRole("button", { name: "キャンセル" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(link);
    expect(
      await screen.findByRole("heading", { level: 1, name: "リリース手順" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/lists/b");
  });

  it("リンクにフォーカスがあるとき、カードの外周にリングを出す（has-[a:focus-visible]）", async () => {
    await seed();
    await open();

    const card = screen
      .getByRole("link", { name: "リリース手順" })
      .closest("li")?.firstElementChild;
    expect(card).toHaveClass(
      "has-[a:focus-visible]:ring-2",
      "has-[a:focus-visible]:ring-primary",
      "has-[a:focus-visible]:ring-offset-2",
    );
  });
});

describe("カードのメニュー（上へ移動・下へ移動）", () => {
  it("先頭のカードには「上へ移動」、末尾のカードには「下へ移動」を出さない", async () => {
    await seed();
    const { user } = await open();
    const items = async (title: string) => {
      await user.click(menuButton(title));
      const sheet = await screen.findByRole("dialog", { name: `${title} の操作` });
      const labels = within(sheet)
        .getAllByRole("button")
        .map((b) => b.textContent);
      await user.click(within(sheet).getByRole("button", { name: "キャンセル" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      return labels;
    };

    expect(await items("朝のルーティン")).toEqual(["下へ移動", "キャンセル"]);
    expect(await items("リリース手順")).toEqual(["上へ移動", "下へ移動", "キャンセル"]);
    expect(await items("旅行の持ち物")).toEqual(["上へ移動", "キャンセル"]);
  });

  it("「上へ移動」で並びが即座に変わって保存され、「更新」の日時は変わらない。結果を読み上げる", async () => {
    await seed();
    const { user } = await open();
    const updatedText = () =>
      within(
        screen.getByRole("link", { name: "旅行の持ち物" }).closest("li") as HTMLElement,
      ).getByText(/^更新 /).textContent;
    const before = updatedText();

    await user.click(menuButton("旅行の持ち物"));
    await user.click(await screen.findByRole("button", { name: "上へ移動" }));

    expect(titles()).toEqual(["朝のルーティン", "旅行の持ち物", "リリース手順"]);
    expect(status()).toHaveTextContent("「旅行の持ち物」を 2 番目に移動しました");
    await waitFor(async () =>
      expect((await listChecklists()).map((c) => c.id)).toEqual(["a", "c", "b"]),
    );
    expect((await db.checklists.get("c"))?.updatedAt).toBe(UPDATED);
    expect(updatedText()).toBe(before);
  });

  it("「下へ移動」で 1 つ下へ動く", async () => {
    await seed();
    const { user } = await open();

    await user.click(menuButton("朝のルーティン"));
    await user.click(await screen.findByRole("button", { name: "下へ移動" }));

    expect(titles()).toEqual(["リリース手順", "朝のルーティン", "旅行の持ち物"]);
    expect(status()).toHaveTextContent("「朝のルーティン」を 2 番目に移動しました");
    await waitFor(async () =>
      expect((await listChecklists()).map((c) => c.id)).toEqual(["b", "a", "c"]),
    );
  });

  it("動かした後のフォーカスは動かしたカードの「⋯」にあり、続けて同じカードを動かせる（ボトムシート）", async () => {
    await seed();
    const { user } = await open();

    await user.click(menuButton("旅行の持ち物"));
    await user.click(await screen.findByRole("button", { name: "上へ移動" }));
    await waitFor(() => expect(menuButton("旅行の持ち物")).toHaveFocus());

    // キーボードで続けて先頭へ
    await user.keyboard("[Enter]");
    const sheet = await screen.findByRole("dialog", { name: "旅行の持ち物 の操作" });
    within(sheet).getByRole("button", { name: "上へ移動" }).focus();
    await user.keyboard("[Enter]");

    expect(titles()).toEqual(["旅行の持ち物", "朝のルーティン", "リリース手順"]);
    await waitFor(() => expect(menuButton("旅行の持ち物")).toHaveFocus());
    await waitFor(async () =>
      expect((await listChecklists()).map((c) => c.id)).toEqual(["c", "a", "b"]),
    );
  });

  it("動かした後のフォーカスは動かしたカードの「⋯」にあり、続けて同じカードを動かせる（ドロップダウン）", async () => {
    const restore = wide();
    try {
      await seed();
      const { user } = await open();

      menuButton("朝のルーティン").focus();
      await user.keyboard("[Enter]");
      await user.click(await screen.findByRole("menuitem", { name: "下へ移動" }));
      expect(titles()).toEqual(["リリース手順", "朝のルーティン", "旅行の持ち物"]);
      await waitFor(() => expect(menuButton("朝のルーティン")).toHaveFocus());

      await user.keyboard("[Enter]");
      await user.click(await screen.findByRole("menuitem", { name: "下へ移動" }));
      expect(titles()).toEqual(["リリース手順", "旅行の持ち物", "朝のルーティン"]);
      await waitFor(() => expect(menuButton("朝のルーティン")).toHaveFocus());
      expect(status()).toHaveTextContent("「朝のルーティン」を 3 番目に移動しました");
    } finally {
      restore();
    }
  });

  it("読み上げの要素は動かすたびに作り直す（同じ文言が続いても読まれる）", async () => {
    const restore = wide();
    try {
      await seed();
      const { user } = await open();

      await user.click(menuButton("リリース手順"));
      await user.click(await screen.findByRole("menuitem", { name: "上へ移動" }));
      const first = status().firstElementChild;
      expect(first).toHaveTextContent("「リリース手順」を 1 番目に移動しました");

      await user.click(menuButton("リリース手順"));
      await user.click(await screen.findByRole("menuitem", { name: "下へ移動" }));
      await user.click(menuButton("リリース手順"));
      await user.click(await screen.findByRole("menuitem", { name: "上へ移動" }));

      const last = status().firstElementChild;
      expect(last).toHaveTextContent("「リリース手順」を 1 番目に移動しました");
      expect(last).not.toBe(first);
    } finally {
      restore();
    }
  });

  it("保存に失敗したら、元の並びに戻してトーストを出す", async () => {
    await seed();
    vi.spyOn(db.checklists, "update").mockRejectedValue(new Error("QuotaExceededError"));
    const { user } = await open();

    await user.click(menuButton("旅行の持ち物"));
    await user.click(await screen.findByRole("button", { name: "上へ移動" }));

    expect(
      await screen.findByText("保存できませんでした。空き容量を確認してください"),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(titles()).toEqual(["朝のルーティン", "リリース手順", "旅行の持ち物"]),
    );
  });
});

describe("検索・絞り込み中は並び替えを出さない（画面設計書 3.1 節）", () => {
  it("検索語を入れた直後（デバウンス前）からメニューを消して案内を出し、検索を消すと戻る", async () => {
    await seed();
    const { user } = await open();
    expect(menuButtons()).toHaveLength(3);
    expect(screen.queryByText(HINT)).not.toBeInTheDocument();

    const box = screen.getByRole("searchbox", { name: "検索" });
    await user.type(box, "手");
    expect(menuButtons()).toHaveLength(0);
    expect(screen.getByText(HINT)).toBeInTheDocument();

    await waitFor(() => expect(titles()).toEqual(["リリース手順"]));
    expect(menuButtons()).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "検索をクリア" }));
    await waitFor(() => expect(menuButtons()).toHaveLength(3));
    expect(screen.queryByText(HINT)).not.toBeInTheDocument();
  });

  it("空白だけの検索語は空とみなし、メニューを出したまま", async () => {
    await seed();
    const { user } = await open();

    await user.type(screen.getByRole("searchbox", { name: "検索" }), "  ");

    expect(menuButtons()).toHaveLength(3);
    expect(screen.queryByText(HINT)).not.toBeInTheDocument();
  });

  it("タグを選んでいる間はメニューを消して案内を出し、外すと戻る。案内はタグチップ列の下", async () => {
    await seed();
    const { user } = await open();
    const group = screen.getByRole("group", { name: "タグで絞り込む" });

    await user.click(within(group).getByRole("button", { name: "家" }));

    expect(menuButtons()).toHaveLength(0);
    const hint = screen.getByText(HINT);
    expect(group.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.click(within(group).getByRole("button", { name: "家" }));
    await waitFor(() => expect(menuButtons()).toHaveLength(3));
    expect(screen.queryByText(HINT)).not.toBeInTheDocument();
  });

  it("リストが 1 件だけなら、メニューも案内も出さない（検索中でも）", async () => {
    await db.checklists.put(makeChecklist({ id: "a", title: "朝のルーティン" }));
    const { user } = await open();
    expect(menuButtons()).toHaveLength(0);

    await user.type(screen.getByRole("searchbox", { name: "検索" }), "朝");

    expect(screen.queryByText(HINT)).not.toBeInTheDocument();
  });

  it("検索を消した直後、検索結果の購読がまだ絞り込んだ結果でも、表示は全件で、「上へ移動」は全件での位置に動かす", async () => {
    await seed();
    const { user } = await open();
    const box = screen.getByRole("searchbox", { name: "検索" });
    await user.type(box, "持ち物");
    await waitFor(() => expect(titles()).toEqual(["旅行の持ち物"]));

    // 空の検索語での検索結果が返らないようにする（検索結果の購読値は絞り込んだまま残る）
    vi.mocked(searchChecklists).mockImplementation(() => new Promise(() => {}));
    await user.clear(box);

    await waitFor(() => expect(menuButtons()).toHaveLength(3));
    expect(titles()).toEqual(["朝のルーティン", "リリース手順", "旅行の持ち物"]);
    await user.click(menuButton("旅行の持ち物"));
    await user.click(await screen.findByRole("button", { name: "上へ移動" }));

    expect(titles()).toEqual(["朝のルーティン", "旅行の持ち物", "リリース手順"]);
    await waitFor(async () =>
      expect((await listChecklists()).map((c) => c.id)).toEqual(["a", "c", "b"]),
    );
  });
});
