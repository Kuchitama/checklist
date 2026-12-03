import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { updateChecklist } from "@/domain/checklists";
import { ChecklistValidationError } from "@/domain/errors";
import { messageFor } from "@/domain/schema";
import type { Checklist } from "@/domain/types";
import { makeChecklist, makeItem, makeSubItem, makeWithSubItems } from "@/test/fixtures";
import { renderApp } from "@/test/render";

// 保存時の検証エラーを作るため、updateChecklist だけ差し替えられるようにする（既定は本物を呼ぶ）
vi.mock("@/domain/checklists", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/domain/checklists")>();
  return { ...actual, updateChecklist: vi.fn(actual.updateChecklist) };
});

type User = ReturnType<typeof userEvent.setup>;

/** 項目とサブ項目のタイトル欄（「項目 3」「項目 3 のサブ項目 2」） */
const ROW_NAME = /^項目 \d+( のサブ項目 \d+)?$/;
const field = (name: string) => screen.getByRole("textbox", { name });
const saveButton = () => screen.getByRole("button", { name: "保存" });
const levelStatus = () => screen.getByRole("status", { name: "項目の操作" });

/** 画面の行を「ラベル=値」の列にする。段と並びをまとめて確かめる */
const rows = () =>
  screen
    .getAllByRole("textbox", { name: ROW_NAME })
    .map(
      (input) => `${input.getAttribute("aria-label") ?? ""}=${(input as HTMLInputElement).value}`,
    );

/** 「⋯」メニュー（幅 640px 未満なのでボトムシート）を開き、出ている操作の名前を返す */
async function menuActions(user: User, label: string) {
  await user.click(screen.getByRole("button", { name: `${label} の操作` }));
  const sheet = await screen.findByRole("dialog", { name: `${label} の操作` });
  return within(sheet)
    .getAllByRole("button")
    .map((button) => button.textContent)
    .filter((name) => name !== "キャンセル");
}

/** 「⋯」メニューから操作を選ぶ */
async function choose(user: User, label: string, action: string) {
  await user.click(screen.getByRole("button", { name: `${label} の操作` }));
  const sheet = await screen.findByRole("dialog", { name: `${label} の操作` });
  await user.click(within(sheet).getByRole("button", { name: action }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: `${label} の操作` })).not.toBeInTheDocument(),
  );
}

async function openEdit(checklist: Checklist = makeWithSubItems("list")) {
  await db.checklists.put(checklist);
  const user = userEvent.setup();
  const result = renderApp([`/lists/${checklist.id}`, `/lists/${checklist.id}/edit`]);
  await screen.findByRole("heading", { name: "リストを編集" });
  return { user, ...result };
}

afterEach(async () => {
  toast.dismiss();
  vi.restoreAllMocks();
  vi.mocked(updateChecklist).mockClear();
  await db.checklists.clear();
});

describe("ListEdit のサブ項目（表示とメニュー）", () => {
  it("サブ項目は親の下の入れ子の列に、「項目 2 のサブ項目 1」の名前で出す", async () => {
    await openEdit();

    expect(rows()).toEqual([
      "項目 1=転居届",
      "項目 2=荷造り",
      "項目 2 のサブ項目 1=台所",
      "項目 2 のサブ項目 2=寝室",
      "項目 2 のサブ項目 3=書斎",
      "項目 3=鍵の返却",
    ]);
    const list = screen.getByRole("list", { name: "項目 2 のサブ項目" });
    expect(within(list).getAllByRole("textbox", { name: ROW_NAME })).toHaveLength(3);
    // サブ項目の行の部品も項目と同じ名前の付け方にする
    expect(screen.getByRole("button", { name: "項目 2 のサブ項目 1 を削除" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "項目 2 のサブ項目 1 の詳細" })).toBeInTheDocument();
  });

  it("メニューには使える操作だけを出す", async () => {
    const { user } = await openEdit();

    // 先頭の項目は直前に項目がないので下げられない
    expect(await menuActions(user, "項目 1")).toEqual(["サブ項目を追加"]);
    await user.keyboard("{Escape}");
    // サブ項目を持つ項目は下げられない（2 段目のサブ項目を作らない）
    expect(await menuActions(user, "項目 2")).toEqual(["サブ項目を追加"]);
    await user.keyboard("{Escape}");
    expect(await menuActions(user, "項目 3")).toEqual(["サブ項目を追加", "1 段下げる"]);
    await user.keyboard("{Escape}");
    expect(await menuActions(user, "項目 2 のサブ項目 2")).toEqual(["1 段上げる"]);
  });

  it("「1 段下げる」で直前の項目の末尾のサブ項目にし、その行へフォーカスして読み上げる", async () => {
    const { user } = await openEdit();

    await choose(user, "項目 3", "1 段下げる");

    expect(rows()).toEqual([
      "項目 1=転居届",
      "項目 2=荷造り",
      "項目 2 のサブ項目 1=台所",
      "項目 2 のサブ項目 2=寝室",
      "項目 2 のサブ項目 3=書斎",
      "項目 2 のサブ項目 4=鍵の返却",
    ]);
    await waitFor(() => expect(field("項目 2 のサブ項目 4")).toHaveFocus());
    expect(levelStatus()).toHaveTextContent("「鍵の返却」を 1 段下げました");
  });

  it("「1 段上げる」で親の直後の項目にし、後ろにあったサブ項目はその項目のサブ項目になる", async () => {
    const { user } = await openEdit();

    await choose(user, "項目 2 のサブ項目 2", "1 段上げる");

    expect(rows()).toEqual([
      "項目 1=転居届",
      "項目 2=荷造り",
      "項目 2 のサブ項目 1=台所",
      "項目 3=寝室",
      "項目 3 のサブ項目 1=書斎",
      "項目 4=鍵の返却",
    ]);
    await waitFor(() => expect(field("項目 3")).toHaveFocus());
    expect(levelStatus()).toHaveTextContent("「寝室」を 1 段上げました");
  });

  it("タイトルが空の行を上げ下げしたら「項目」と読み上げる", async () => {
    const { user } = await openEdit();
    await user.clear(field("項目 3"));

    await choose(user, "項目 3", "1 段下げる");

    await waitFor(() => expect(levelStatus()).toHaveTextContent("項目を 1 段下げました"));
  });

  it("「サブ項目を追加」でその項目のサブ項目の末尾に空行を足し、フォーカスして読み上げる", async () => {
    const { user } = await openEdit();

    await choose(user, "項目 2", "サブ項目を追加");

    expect(rows()).toContain("項目 2 のサブ項目 4=");
    await waitFor(() => expect(field("項目 2 のサブ項目 4")).toHaveFocus());
    expect(levelStatus()).toHaveTextContent("サブ項目を追加しました");

    // サブ項目のない項目には最初のサブ項目として足す。同じ文言でも読み上げ直すよう、要素を作り直す
    const firstNotice = levelStatus().firstElementChild;
    await choose(user, "項目 1", "サブ項目を追加");
    expect(levelStatus()).toHaveTextContent("サブ項目を追加しました");
    expect(levelStatus().firstElementChild).not.toBe(firstNotice);
    expect(rows().slice(0, 3)).toEqual(["項目 1=転居届", "項目 1 のサブ項目 1=", "項目 2=荷造り"]);
    await waitFor(() => expect(field("項目 1 のサブ項目 1")).toHaveFocus());
  });

  describe("幅 640px 以上（ドロップダウン）", () => {
    const originalMatchMedia = window.matchMedia;
    beforeEach(() => {
      window.matchMedia = (query: string) =>
        ({
          ...originalMatchMedia(query),
          matches: query === "(min-width: 640px)",
        }) as MediaQueryList;
    });
    afterEach(() => {
      window.matchMedia = originalMatchMedia;
    });

    it("操作の後はメニューのトリガーではなく、動かした行のタイトルにフォーカスする", async () => {
      const { user } = await openEdit();

      await user.click(screen.getByRole("button", { name: "項目 3 の操作" }));
      await user.click(await screen.findByRole("menuitem", { name: "1 段下げる" }));

      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
      expect(field("項目 2 のサブ項目 4")).toHaveFocus();
    });

    it("「サブ項目を追加」の後も、トリガーではなく新しい行のタイトルにフォーカスする", async () => {
      const { user } = await openEdit();

      await user.click(screen.getByRole("button", { name: "項目 1 の操作" }));
      await user.click(await screen.findByRole("menuitem", { name: "サブ項目を追加" }));

      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
      expect(field("項目 1 のサブ項目 1")).toHaveFocus();
    });

    it("Esc でメニューを閉じたら、トリガーへフォーカスを戻す", async () => {
      const { user } = await openEdit();
      const trigger = screen.getByRole("button", { name: "項目 3 の操作" });

      await user.click(trigger);
      await screen.findByRole("menu");
      await user.keyboard("{Escape}");

      await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
      expect(trigger).toHaveFocus();
    });
  });
});

describe("ListEdit のサブ項目（段の変更と未完成の期限）", () => {
  // jsdom の日付欄は判定を持たないので、ブラウザの validity.badInput（未完成の入力。value は空）を手で置く
  const markBadInput = (input: HTMLElement) =>
    Object.defineProperty(input, "validity", { value: { badInput: true }, configurable: true });
  const message = messageFor("invalid_date", "期限");
  const dueField = (name: string) => screen.getByLabelText(name, { selector: "input" });

  it("期限が未完成の行は段を変えず、その期限欄にエラーを出してフォーカスする（行を作り直すと入力が消えるため）", async () => {
    const { user } = await openEdit();
    await user.click(screen.getByRole("button", { name: "項目 3 の詳細" }));
    markBadInput(dueField("項目 3 の期限"));

    await choose(user, "項目 3", "1 段下げる");

    expect(rows().at(-1)).toBe("項目 3=鍵の返却");
    await waitFor(() => expect(dueField("項目 3 の期限")).toHaveFocus());
    expect(dueField("項目 3 の期限")).toHaveAccessibleDescription(message);
    expect(levelStatus()).toHaveTextContent("");
  });

  it("「1 段上げる」で親が変わる後ろのサブ項目も確かめる。閉じた「詳細」の中なら開く", async () => {
    const { user } = await openEdit();
    const details = screen.getByRole("button", { name: "項目 2 のサブ項目 3 の詳細" });
    await user.click(details);
    const due = dueField("項目 2 のサブ項目 3 の期限");
    markBadInput(due);
    // 欄を離れたときに未完成の旗を記録する。閉じると欄はなくなり、旗で判定する
    fireEvent.blur(due);
    await user.click(details);

    await choose(user, "項目 2 のサブ項目 2", "1 段上げる");

    expect(rows()).toEqual([
      "項目 1=転居届",
      "項目 2=荷造り",
      "項目 2 のサブ項目 1=台所",
      "項目 2 のサブ項目 2=寝室",
      "項目 2 のサブ項目 3=書斎",
      "項目 3=鍵の返却",
    ]);
    await waitFor(() => expect(dueField("項目 2 のサブ項目 3 の期限")).toHaveFocus());
    expect(dueField("項目 2 のサブ項目 3 の期限")).toHaveAccessibleDescription(message);
  });

  it("前にある兄弟や、作り直されない行の未完成の期限では止めない", async () => {
    const { user } = await openEdit();
    await user.click(screen.getByRole("button", { name: "項目 2 のサブ項目 1 の詳細" }));
    markBadInput(dueField("項目 2 のサブ項目 1 の期限"));

    await choose(user, "項目 2 のサブ項目 2", "1 段上げる");

    expect(rows()[3]).toBe("項目 3=寝室");
    await waitFor(() => expect(field("項目 3")).toHaveFocus());
  });
});

describe("ListEdit のサブ項目（Enter と削除）", () => {
  it("項目のタイトルで Enter を押すと、サブ項目の後ろに項目を追加する", async () => {
    const { user } = await openEdit();

    await user.click(field("項目 2"));
    await user.keyboard("{Enter}");

    expect(rows()).toEqual([
      "項目 1=転居届",
      "項目 2=荷造り",
      "項目 2 のサブ項目 1=台所",
      "項目 2 のサブ項目 2=寝室",
      "項目 2 のサブ項目 3=書斎",
      "項目 3=",
      "項目 4=鍵の返却",
    ]);
    expect(field("項目 3")).toHaveFocus();
  });

  it("サブ項目のタイトルで Enter を押すと、直下にサブ項目を追加する", async () => {
    const { user } = await openEdit();

    await user.click(field("項目 2 のサブ項目 1"));
    await user.keyboard("{Enter}");

    expect(rows().slice(2, 6)).toEqual([
      "項目 2 のサブ項目 1=台所",
      "項目 2 のサブ項目 2=",
      "項目 2 のサブ項目 3=寝室",
      "項目 2 のサブ項目 4=書斎",
    ]);
    expect(field("項目 2 のサブ項目 2")).toHaveFocus();
  });

  it("IME の変換確定の Enter（isComposing、Safari の keyCode 229）では行を追加しない", async () => {
    await openEdit();
    const before = rows();

    fireEvent.keyDown(field("項目 2 のサブ項目 1"), { key: "Enter", isComposing: true });
    fireEvent.keyDown(field("項目 2 のサブ項目 1"), { key: "Enter", keyCode: 229 });
    fireEvent.keyDown(field("項目 1"), { key: "Enter", keyCode: 229 });

    expect(rows()).toEqual(before);
  });

  it("サブ項目は確認なしで消せる", async () => {
    const { user } = await openEdit();

    await user.click(screen.getByRole("button", { name: "項目 2 のサブ項目 2 を削除" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(rows()).toEqual([
      "項目 1=転居届",
      "項目 2=荷造り",
      "項目 2 のサブ項目 1=台所",
      "項目 2 のサブ項目 2=書斎",
      "項目 3=鍵の返却",
    ]);
  });

  it("サブ項目を持つ項目の削除は確認を出し、キャンセルなら削除ボタンへフォーカスを戻す", async () => {
    const { user } = await openEdit();
    const remove = screen.getByRole("button", { name: "項目 2 を削除" });

    await user.click(remove);
    const dialog = await screen.findByRole("alertdialog", { name: "「荷造り」を削除しますか？" });
    expect(dialog).toHaveAccessibleDescription("サブ項目 3 件も削除されます。");
    await user.click(within(dialog).getByRole("button", { name: "キャンセル" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(remove).toHaveFocus();
    expect(rows()).toHaveLength(6);
  });

  it("確定するとサブ項目ごと消し、直前の行のタイトルへフォーカスする", async () => {
    const { user } = await openEdit();

    await user.click(screen.getByRole("button", { name: "項目 2 を削除" }));
    const dialog = await screen.findByRole("alertdialog", { name: "「荷造り」を削除しますか？" });
    await user.click(within(dialog).getByRole("button", { name: "削除" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(rows()).toEqual(["項目 1=転居届", "項目 2=鍵の返却"]);
    expect(field("項目 1")).toHaveFocus();
  });

  it("直前の行がサブ項目なら、そのサブ項目のタイトルへフォーカスする", async () => {
    const { user } = await openEdit(
      makeChecklist({
        id: "list",
        items: [
          makeItem({
            id: "p",
            title: "前",
            children: [makeSubItem({ id: "p1", title: "前の子" })],
          }),
          makeItem({
            id: "q",
            title: "後",
            children: [makeSubItem({ id: "q1", title: "後の子" })],
          }),
        ],
      }),
    );

    await user.click(screen.getByRole("button", { name: "項目 2 を削除" }));
    await user.click(await screen.findByRole("button", { name: "削除" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(field("項目 1 のサブ項目 1")).toHaveFocus();
  });

  it("先頭の項目を消したら「項目を追加」へフォーカスする。タイトルが空なら「この項目」と聞く", async () => {
    const { user } = await openEdit(
      makeChecklist({
        id: "list",
        items: [
          makeItem({ id: "p", title: "", children: [makeSubItem({ id: "p1", title: "子" })] }),
        ],
      }),
    );

    await user.click(screen.getByRole("button", { name: "項目 1 を削除" }));
    const dialog = await screen.findByRole("alertdialog", { name: "この項目を削除しますか？" });
    expect(dialog).toHaveAccessibleDescription("サブ項目 1 件も削除されます。");
    await user.click(within(dialog).getByRole("button", { name: "削除" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.queryAllByRole("textbox", { name: ROW_NAME })).toHaveLength(0);
    expect(screen.getByRole("button", { name: "項目を追加" })).toHaveFocus();
  });
});

describe("ListEdit のサブ項目（並び替え）", () => {
  const ROW_HEIGHT = 48;

  // jsdom は要素の位置をすべて 0 で返すので、編集画面の li だけ、同じ列の中の順から縦に並んだ位置を返す
  beforeEach(() => {
    const original = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      const list = this.parentElement;
      const inEditor = this.closest("section")?.getAttribute("aria-labelledby") === "items-heading";
      if (this.tagName !== "LI" || !list || !inEditor) return original.call(this);
      const top = Array.from(list.children).indexOf(this) * ROW_HEIGHT;
      return {
        x: 0,
        y: top,
        top,
        left: 0,
        width: 320,
        height: ROW_HEIGHT,
        right: 320,
        bottom: top + ROW_HEIGHT,
        toJSON: () => ({}),
      } as DOMRect;
    });
  });

  it("サブ項目のハンドルにも日本語の役割と操作説明が付く", async () => {
    await openEdit();
    const handle = screen.getByRole("button", { name: "項目 2 のサブ項目 1 を並び替え" });

    await waitFor(() =>
      expect(handle).toHaveAccessibleDescription(/Space を押してサブ項目を持ち上げ/),
    );
    expect(handle).toHaveAttribute("aria-roledescription", "並び替えできるサブ項目");
  });

  it("サブ項目は同じ親の中で並び替え、サブ項目として読み上げる", async () => {
    const { user } = await openEdit();
    const status = () => screen.getByRole("status", { name: "項目 2 のサブ項目の並び替え" });

    screen.getByRole("button", { name: "項目 2 のサブ項目 1 を並び替え" }).focus();
    await user.keyboard("[Space]");
    await waitFor(() => expect(status()).toHaveTextContent("サブ項目 1 を持ち上げました"));
    await user.keyboard("[ArrowDown]");
    await waitFor(() => expect(status()).toHaveTextContent("サブ項目 1 を 2 番目に移動しました"));
    await user.keyboard("[Space]");

    await waitFor(() =>
      expect(rows().slice(2, 5)).toEqual([
        "項目 2 のサブ項目 1=寝室",
        "項目 2 のサブ項目 2=台所",
        "項目 2 のサブ項目 3=書斎",
      ]),
    );
    expect(status()).toHaveTextContent("サブ項目 1 を 2 番目に置きました");
    // 項目の列は動かない
    expect(rows()[0]).toBe("項目 1=転居届");
    expect(rows()[5]).toBe("項目 3=鍵の返却");
  });

  it("項目を動かすとサブ項目も一緒に動く", async () => {
    const { user } = await openEdit();
    const status = () => screen.getByRole("status", { name: "並び替え" });

    screen.getByRole("button", { name: "項目 2 を並び替え" }).focus();
    await user.keyboard("[Space]");
    await waitFor(() => expect(status()).toHaveTextContent("項目 2 を持ち上げました"));
    await user.keyboard("[ArrowDown]");
    await waitFor(() => expect(status()).toHaveTextContent("項目 2 を 3 番目に移動しました"));
    await user.keyboard("[Space]");

    await waitFor(() =>
      expect(rows()).toEqual([
        "項目 1=転居届",
        "項目 2=鍵の返却",
        "項目 3=荷造り",
        "項目 3 のサブ項目 1=台所",
        "項目 3 のサブ項目 2=寝室",
        "項目 3 のサブ項目 3=書斎",
      ]),
    );
  });
});

describe("ListEdit のサブ項目（保存と検証）", () => {
  it("段を上げ下げした既存の項目は同じ id で保存し、チェック状態を引き継ぐ。追加したサブ項目も保存する", async () => {
    const { user, router } = await openEdit(
      makeChecklist({
        id: "list",
        items: [
          makeItem({ id: "a", title: "一" }),
          makeItem({
            id: "b",
            title: "二",
            checked: true,
            checkedAt: "2026-10-02T00:00:00.000Z",
          }),
          makeItem({
            id: "p",
            title: "親",
            children: [
              makeSubItem({ id: "x", title: "子1" }),
              makeSubItem({
                id: "y",
                title: "子2",
                checked: true,
                checkedAt: "2026-10-03T00:00:00.000Z",
              }),
            ],
          }),
        ],
      }),
    );

    await choose(user, "項目 2", "1 段下げる");
    await choose(user, "項目 2 のサブ項目 2", "1 段上げる");
    await choose(user, "項目 3", "サブ項目を追加");
    await user.type(field("項目 3 のサブ項目 1"), "新しい子");
    await user.click(saveButton());

    await waitFor(() => expect(router.state.location.pathname).toBe("/lists/list"));
    const stored = await db.checklists.get("list");
    const shape = stored?.items.map((item) => ({
      id: item.id,
      title: item.title,
      checked: item.checked,
      children: item.children.map((child) => ({
        id: child.id,
        title: child.title,
        checked: child.checked,
      })),
    }));
    expect(shape).toEqual([
      // 下げた「二」はチェック済みのまま「一」の子になり、「一」は子から完了になる
      { id: "a", title: "一", checked: true, children: [{ id: "b", title: "二", checked: true }] },
      {
        id: "p",
        title: "親",
        checked: false,
        children: [{ id: "x", title: "子1", checked: false }],
      },
      // 上げた「子2」はチェック済みだが、新しい子が未完了なので未完了になる
      {
        id: "y",
        title: "子2",
        checked: false,
        children: [{ id: expect.any(String), title: "新しい子", checked: false }],
      },
    ]);
    expect(stored?.items[0]?.children[0]?.checkedAt).toBe("2026-10-02T00:00:00.000Z");
  });

  it("段を変えて戻すと「変更あり」にならない", async () => {
    const { user, router } = await openEdit();

    await choose(user, "項目 3", "1 段下げる");
    await choose(user, "項目 2 のサブ項目 4", "1 段上げる");
    await user.click(screen.getByRole("button", { name: "キャンセル" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/lists/list"));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("段を変えただけでも「変更あり」になる", async () => {
    const { user } = await openEdit();

    await choose(user, "項目 3", "1 段下げる");
    await user.click(screen.getByRole("button", { name: "キャンセル" }));

    expect(
      await screen.findByRole("alertdialog", { name: "変更を破棄しますか？" }),
    ).toBeInTheDocument();
  });

  it("空のサブ項目を保存しようとすると、その欄の直下にエラーを出してフォーカスする", async () => {
    const { user, router } = await openEdit();
    await choose(user, "項目 1", "サブ項目を追加");

    await user.click(saveButton());

    const message = messageFor("required", "項目名");
    await waitFor(() => expect(field("項目 1 のサブ項目 1")).toHaveFocus());
    expect(field("項目 1 のサブ項目 1")).toHaveAccessibleDescription(message);
    expect(router.state.location.pathname).toBe("/lists/list/edit");
  });

  it("サブ項目の閉じた「詳細」の欄のエラーは、開いてその欄にフォーカスする", async () => {
    const { user } = await openEdit();
    const details = screen.getByRole("button", { name: "項目 2 のサブ項目 2 の詳細" });
    await user.click(details);
    await user.type(field("項目 2 のサブ項目 2 の URL"), "ftp://example.com");
    await user.click(details);

    await user.click(saveButton());

    const url = await screen.findByRole("textbox", { name: "項目 2 のサブ項目 2 の URL" });
    await waitFor(() => expect(url).toHaveFocus());
    expect(url).toHaveAccessibleDescription(messageFor("invalid_url", "URL"));
  });

  it("保存時にサブ項目の id の違反が返ったら、そのサブ項目のタイトルに出す", async () => {
    const message = messageFor("unknown_id", undefined);
    vi.mocked(updateChecklist).mockRejectedValueOnce(
      new ChecklistValidationError([
        { path: ["items", 1, "children", 2, "id"], code: "unknown_id", message },
      ]),
    );
    const { user, router } = await openEdit();

    await user.click(saveButton());

    await waitFor(() => expect(field("項目 2 のサブ項目 3")).toHaveFocus());
    expect(field("項目 2 のサブ項目 3")).toHaveAccessibleDescription(message);
    expect(field("項目 2")).not.toHaveAccessibleDescription(message);
    expect(router.state.location.pathname).toBe("/lists/list/edit");
  });

  it("欄を指さない違反は、その項目・サブ項目のタイトルに出す", async () => {
    const message = messageFor("invalid_type", undefined);
    vi.mocked(updateChecklist).mockRejectedValueOnce(
      new ChecklistValidationError([
        { path: ["items", 0], code: "invalid_type", message },
        { path: ["items", 1, "children", 1], code: "invalid_type", message },
      ]),
    );
    const { user } = await openEdit();

    await user.click(saveButton());

    await waitFor(() => expect(field("項目 1")).toHaveFocus());
    expect(field("項目 1")).toHaveAccessibleDescription(message);
    expect(field("項目 2 のサブ項目 2")).toHaveAccessibleDescription(message);
  });
});
