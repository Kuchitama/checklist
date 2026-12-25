/**
 * 一覧の並び替えの楽観更新（画面設計書 5.5 節）。保存（move）と読み直し（reload）の完了と、
 * 購読値（all）の更新の順序を、テストから一つずつ進めて確かめる
 */
import { act, renderHook } from "@testing-library/react";
import { type ReactNode, StrictMode, useLayoutEffect, useRef } from "react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Checklist } from "@/domain/types";
import { makeChecklist } from "@/test/fixtures";
import { type ListOrderDeps, useListOrder } from "./useListOrder";

vi.mock("sonner", async (importOriginal) => {
  const actual = await importOriginal<typeof import("sonner")>();
  return { ...actual, toast: Object.assign(vi.fn(), { error: vi.fn() }) };
});

/** 外から解決・失敗させられる Promise */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const lists = Object.fromEntries(
  ["a", "b", "c", "d"].map((id) => [id, makeChecklist({ id, title: `リスト ${id}` })]),
) as Record<string, Checklist>;

/** id の並びから購読値（毎回新しい配列）を作る */
const snapshot = (ids: string) => [...ids].map((id) => lists[id] ?? makeChecklist({ id }));

/** 呼ばれた順に保存・読み直しを積み、テストから完了させる */
function fakeDeps() {
  const moves: { args: [string, number]; d: ReturnType<typeof deferred<void>> }[] = [];
  const reloads: ReturnType<typeof deferred<Checklist[]>>[] = [];
  const deps: ListOrderDeps = {
    move: (id, toIndex) => {
      const d = deferred<void>();
      moves.push({ args: [id, toIndex], d });
      return d.promise;
    },
    reload: () => {
      const d = deferred<Checklist[]>();
      reloads.push(d);
      return d.promise;
    },
  };
  return { deps, moves, reloads };
}

function setup(initial: string) {
  const fake = fakeDeps();
  const wrapper = ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>;
  const view = renderHook(({ all }) => useListOrder(all, fake.deps), {
    initialProps: { all: snapshot(initial) as Checklist[] | undefined },
    wrapper,
  });
  const shown = () => (view.result.current.shown ?? []).map((c) => c.id).join("");
  /** 購読値の更新（DB の変更の通知）を届ける */
  const deliver = (ids: string) => view.rerender({ all: snapshot(ids) });
  const move = (id: string, toIndex: number) => act(() => view.result.current.move(id, toIndex));
  return { ...fake, view, shown, deliver, move };
}

/** Promise の完了を画面に反映させる */
const flush = () => act(async () => {});

beforeEach(() => {
  vi.mocked(toast.error).mockClear();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("useListOrder（画面設計書 5.5 節）", () => {
  it("動かすと保存の完了を待たずに並びを変え、moveChecklist に id と toIndex を渡す", () => {
    const t = setup("abcd");

    t.move("a", 2);

    expect(t.shown()).toBe("bcad");
    expect(t.moves.map((m) => m.args)).toEqual([["a", 2]]);
  });

  it("保存の完了が購読値の更新より先に届いても、古い並びに戻らない。読み直しの後、購読値に合流する", async () => {
    const t = setup("abcd");
    t.move("d", 0);

    t.moves[0]?.d.resolve();
    await flush();
    // 購読値はまだ古い（abcd）が、表示は保つ
    expect(t.shown()).toBe("dabc");
    expect(t.reloads).toHaveLength(1);

    t.reloads[0]?.resolve(snapshot("dabc"));
    await flush();
    expect(t.shown()).toBe("dabc");

    t.deliver("dabc");
    expect(t.shown()).toBe("dabc");
    // 合流した後は購読値に従う（別のタブの変更も出る）
    t.deliver("adbc");
    expect(t.shown()).toBe("adbc");
  });

  it("購読値の更新が保存の完了より先に届いても、表示は変わらず、完了後に合流する", async () => {
    const t = setup("abcd");
    t.move("b", 3);

    t.deliver("acdb");
    expect(t.shown()).toBe("acdb");

    t.moves[0]?.d.resolve();
    await flush();
    t.reloads[0]?.resolve(snapshot("acdb"));
    await flush();
    expect(t.shown()).toBe("acdb");
    t.deliver("cadb");
    expect(t.shown()).toBe("cadb");
  });

  it("続けて 2 回動かし、1 回目の購読値が先に届いても、2 回目の並びのまま（古い並びに戻らない）", async () => {
    const t = setup("abcd");
    t.move("a", 1); // bacd
    t.move("a", 2); // bcad
    expect(t.moves.map((m) => m.args)).toEqual([
      ["a", 1],
      ["a", 2],
    ]);

    t.moves[0]?.d.resolve();
    await flush();
    t.deliver("bacd");
    expect(t.shown()).toBe("bcad");
    // 2 回目が保存中なので読み直さない
    expect(t.reloads).toHaveLength(0);

    t.moves[1]?.d.resolve();
    await flush();
    t.reloads[0]?.resolve(snapshot("bcad"));
    await flush();
    t.deliver("bcad");
    expect(t.shown()).toBe("bcad");
  });

  it("保存に失敗したら、トーストを出し、DB を読み直してその並びに巻き戻す", async () => {
    const t = setup("abcd");
    t.move("c", 0);
    expect(t.shown()).toBe("cabd");

    t.moves[0]?.d.reject(new Error("QuotaExceededError"));
    await flush();
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith("保存できませんでした。空き容量を確認してください", {
      duration: 5000,
    });

    // DB を読み直し、その並び（失敗した移動は入っていない）に巻き戻す
    expect(t.reloads).toHaveLength(1);
    t.reloads[0]?.resolve(snapshot("abcd"));
    await flush();
    expect(t.shown()).toBe("abcd");
  });

  it("2 回のうち 1 回目だけ失敗したら、2 回目の完了を待ってから DB を読み直して巻き戻す", async () => {
    const t = setup("abcd");
    t.move("d", 0); // dabc（失敗する）
    t.move("b", 0); // bdac

    t.moves[0]?.d.reject(new Error("QuotaExceededError"));
    await flush();
    // 2 回目が保存中なので、まだ巻き戻さない
    expect(t.shown()).toBe("bdac");
    expect(toast.error).toHaveBeenCalledTimes(1);

    expect(t.reloads).toHaveLength(0);

    // 2 回目は成功し、DB は b を先頭にした並び（1 回目は保存されていない）。読み直して巻き戻す
    t.moves[1]?.d.resolve();
    await flush();
    expect(t.reloads).toHaveLength(1);
    t.reloads[0]?.resolve(snapshot("bacd"));
    await flush();
    expect(t.shown()).toBe("bacd");
    t.deliver("bacd");
    expect(t.shown()).toBe("bacd");

    // 次の操作でも、保存の後に読み直して合流する
    t.move("a", 0);
    t.moves[2]?.d.resolve();
    await flush();
    expect(t.reloads).toHaveLength(2);
    t.reloads[1]?.resolve(snapshot("abcd"));
    await flush();
    expect(t.shown()).toBe("abcd");
  });

  it("1 回目は成功し 2 回目が失敗して、1 回目の購読値がまだ届いていなくても、1 回目の移動を取り消して見せない", async () => {
    const t = setup("abcd");
    t.move("c", 0); // cabd（成功する）
    t.move("d", 0); // dcab（失敗する）

    // 1 回目は保存済みだが、その購読値はまだ届いていない（購読値は abcd のまま）
    t.moves[0]?.d.resolve();
    t.moves[1]?.d.reject(new Error("QuotaExceededError"));
    await flush();
    expect(toast.error).toHaveBeenCalledTimes(1);
    // 購読値（abcd）に戻すと、成功した 1 回目まで取り消したように見える。DB を読み直して合流する
    expect(t.shown()).not.toBe("abcd");
    expect(t.reloads).toHaveLength(1);

    t.reloads[0]?.resolve(snapshot("cabd"));
    await flush();
    expect(t.shown()).toBe("cabd");

    t.deliver("cabd");
    expect(t.shown()).toBe("cabd");
  });

  it("保存中に別のタブでリストが増えたら（id の集合が変わったら）、すぐに DB の並びを出す", async () => {
    const t = setup("abc");
    t.move("c", 0);
    expect(t.shown()).toBe("cab");

    t.deliver("xabc");
    expect(t.shown()).toBe("xabc");

    // 表示中の並び（xabc）から次を動かせる（増えたリストも動かせる）
    t.move("x", 1);
    expect(t.shown()).toBe("axbc");

    // 保存がすべて終わると読み直して DB の最終値に合わせる
    t.moves[0]?.d.resolve();
    t.moves[1]?.d.resolve();
    await flush();
    t.reloads[0]?.resolve(snapshot("cxab"));
    await flush();
    expect(t.shown()).toBe("cxab");
    t.deliver("cxab");
    expect(t.shown()).toBe("cxab");
  });

  it("別のタブが先に並びを変えていても、保存後の読み直しで DB の最終値に合流し、固まらない", async () => {
    // 表示は abc のまま、別のタブが cab を保存した（その購読値はまだ届いていない）
    const t = setup("abc");
    t.move("b", 0);
    expect(t.shown()).toBe("bac");

    // 別のタブの cab が届いても、保存中は楽観表示のまま
    t.deliver("cab");
    expect(t.shown()).toBe("bac");

    t.moves[0]?.d.resolve();
    await flush();
    // DB は cab の b を先頭へ動かした bca。楽観表示（bac）とも購読値（cab）とも一致しない
    t.reloads[0]?.resolve(snapshot("bca"));
    await flush();
    expect(t.shown()).toBe("bca");

    t.deliver("bca");
    expect(t.shown()).toBe("bca");
    // 合流した後は購読値に従う
    t.deliver("abc");
    expect(t.shown()).toBe("abc");
  });

  it("読み直しの最中に別のタブの保存の購読値が届いたら、読み直しをやり直し、古い読み直しの結果で上書きしない", async () => {
    const t = setup("abc");
    t.move("c", 0); // cab
    t.moves[0]?.d.resolve();
    await flush();
    expect(t.reloads).toHaveLength(1);

    // 読み直しの読み取りの後に別のタブが acb を保存し、その購読値が読み直しの完了より先に届く
    t.deliver("acb");
    t.reloads[0]?.resolve(snapshot("cab"));
    await flush();
    // 古い結果（cab）では合流せず、読み直しをやり直す
    expect(t.reloads).toHaveLength(2);

    t.reloads[1]?.resolve(snapshot("acb"));
    await flush();
    expect(t.shown()).toBe("acb");
    // 合流した後は購読値に従う
    t.deliver("bac");
    expect(t.shown()).toBe("bac");
  });

  it("読み直しの後、購読値が楽観表示と一致しなくても、新しい購読値が届けばそれに従う", async () => {
    const t = setup("abc");
    t.move("c", 0);
    t.moves[0]?.d.resolve();
    await flush();
    t.reloads[0]?.resolve(snapshot("cab"));
    await flush();

    // 読み直しの後に別のタブがさらに並べ替えた
    t.deliver("acb");
    expect(t.shown()).toBe("acb");
  });

  it("読み直しの間に次を動かしたら、古い読み直しの結果を捨てる", async () => {
    const t = setup("abcd");
    t.move("d", 0); // dabc
    t.moves[0]?.d.resolve();
    await flush();
    expect(t.reloads).toHaveLength(1);

    t.move("c", 0); // cdab
    t.reloads[0]?.resolve(snapshot("dabc"));
    await flush();
    expect(t.shown()).toBe("cdab");

    t.moves[1]?.d.resolve();
    await flush();
    t.reloads[1]?.resolve(snapshot("cdab"));
    await flush();
    t.deliver("cdab");
    expect(t.shown()).toBe("cdab");
  });

  it("読み直しの間に次を動かした後で古い読み直しが失敗しても、巻き戻らない", async () => {
    const t = setup("abcd");
    t.move("d", 0); // dabc
    t.moves[0]?.d.resolve();
    await flush();

    t.move("c", 0); // cdab
    t.reloads[0]?.reject(new Error("読み取り失敗"));
    await flush();

    expect(t.shown()).toBe("cdab");
  });

  it("読み直しが失敗したら（次の操作がなければ）購読値の並びに戻す", async () => {
    const t = setup("abcd");
    t.move("d", 0);
    t.deliver("dabc");
    t.moves[0]?.d.resolve();
    await flush();

    t.reloads[0]?.reject(new Error("読み取り失敗"));
    await flush();

    expect(t.shown()).toBe("dabc");
    t.deliver("abcd");
    expect(t.shown()).toBe("abcd");
  });

  it("購読値が届いた描画の effect が走る前に次を動かしても、その effect が次の並びを消さない", async () => {
    // 負荷が高いと、購読値が届いた描画の effect（購読値に戻す判定）が走る前に、次の操作のイベントが届く。
    // その effect は古い order と syncedFrom を見て判定するので、そのまま消すと次の楽観表示まで消える（Issue #131）。
    // ここでは購読値が届いた描画の useLayoutEffect（effect より先に走る）で次を動かして、その順序を作る
    const fake = fakeDeps();
    const wrapper = ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>;
    const view = renderHook(
      ({ all, next }) => {
        const order = useListOrder(all, fake.deps);
        const delivered = useRef(all);
        useLayoutEffect(() => {
          if (delivered.current === all) return;
          delivered.current = all;
          if (next) order.move(...next);
        });
        return order;
      },
      {
        initialProps: {
          all: snapshot("abc") as Checklist[],
          next: undefined as [string, number] | undefined,
        },
        wrapper,
      },
    );
    const shown = () => (view.result.current.shown ?? []).map((c) => c.id).join("");

    // 1 回目: c を 2 番目へ。保存と読み直しが終わり、購読値はまだ届いていない（読み直しの結果で表示している）
    act(() => view.result.current.move("c", 1));
    fake.moves[0]?.d.resolve();
    await flush();
    fake.reloads[0]?.resolve(snapshot("acb"));
    await flush();
    expect(shown()).toBe("acb");

    // 1 回目の購読値が届いた描画で、effect より先に c を先頭へ動かす
    view.rerender({ all: snapshot("acb"), next: ["c", 0] });
    expect(shown()).toBe("cab");
    expect(fake.moves.map((m) => m.args)).toEqual([
      ["c", 1],
      ["c", 0],
    ]);

    // 2 回目の保存と読み直しが終われば、DB の並びに合流する
    fake.moves[1]?.d.resolve();
    await flush();
    fake.reloads[1]?.resolve(snapshot("cab"));
    await flush();
    view.rerender({ all: snapshot("cab"), next: undefined });
    expect(shown()).toBe("cab");
  });

  it("並び替えていなければ購読値をそのまま出す。購読値が読み込み中なら undefined", () => {
    const t = setup("abc");
    expect(t.shown()).toBe("abc");

    t.view.rerender({ all: undefined });
    expect(t.view.result.current.shown).toBeUndefined();
  });

  it("toIndex は表示中の並びでの位置。範囲外は端に置く", () => {
    const t = setup("abc");
    t.move("a", 9);
    expect(t.shown()).toBe("bca");
    t.move("a", -1);
    expect(t.shown()).toBe("abc");
  });
});
