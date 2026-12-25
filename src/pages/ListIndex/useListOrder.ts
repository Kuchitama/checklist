import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { listChecklists, moveChecklist } from "@/domain/checklists";
import type { Checklist } from "@/domain/types";

/** 保存と読み直し。テストでは完了の順序を外から決めるため差し替える */
export type ListOrderDeps = {
  move: (id: string, toIndex: number) => Promise<void>;
  reload: () => Promise<Checklist[]>;
};

const defaultDeps: ListOrderDeps = { move: moveChecklist, reload: listChecklists };

const SAVE_FAILED = "保存できませんでした。空き容量を確認してください";

const sameSet = (a: string[], b: string[]) => {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((id) => set.has(id));
};

const sameSequence = (a: string[], b: string[]) =>
  a.length === b.length && a.every((id, i) => id === b[i]);

/**
 * 一覧の並び替えの楽観更新（画面設計書 5.5 節）。
 * 動かすと保存（moveChecklist）の完了を待たずに並びを変え、保存がすべて終わったら DB を読み直して最終値に合流し、
 * その後は購読値（all）の並びに戻す。all は検索・絞り込みをしていない全件の購読値を渡す（3.1 節）。
 * toIndex は表示中の並びでの位置（0 始まり。動かした後の位置）
 */
export function useListOrder(all: Checklist[] | undefined, deps: ListOrderDeps = defaultDeps) {
  // 表示中の並び（id の列）。null なら購読値の順で出す
  const [order, setOrder] = useState<string[] | null>(null);
  // 手順 4 の読み直しが返った時点で受け取っていた購読値。これと別の購読値が届いたら order を消す
  const [syncedFrom, setSyncedFrom] = useState<Checklist[] | null>(null);
  // 続けて動かしたとき、描画を待たずに最新の並びから次の並びを作るため、state と同じ値を ref にも持つ
  const orderRef = useRef<string[] | null>(null);
  // 最後に描画した購読値と表示の並び。読み直しの結果を受け取るときと、動かすときに使う
  const allRef = useRef(all);
  const shownIdsRef = useRef<string[]>([]);
  // 完了していない保存の数と、動かした回数（古い読み直しの結果を捨てるため）
  const pending = useRef(0);
  const generation = useRef(0);

  const apply = useCallback((next: string[] | null, synced: Checklist[] | null = null) => {
    orderRef.current = next;
    setOrder(next);
    setSyncedFrom(synced);
  }, []);

  const shown = useMemo(() => {
    if (all === undefined || order === null) return all;
    const ids = all.map((c) => c.id);
    // id の集合が食い違う（別のタブで作った・消した）なら購読値で出す。order は下の effect で消す（手順 6）
    if (!sameSet(ids, order)) return all;
    const byId = new Map(all.map((c) => [c.id, c]));
    return order.flatMap((id) => byId.get(id) ?? []);
  }, [all, order]);

  // 描画と同じタイミングで更新し、Promise の完了がその間に割り込んでも最後に描画した値を読めるようにする
  useLayoutEffect(() => {
    allRef.current = all;
    shownIdsRef.current = (shown ?? []).map((c) => c.id);
  }, [all, shown]);

  useEffect(() => {
    if (order === null || all === undefined) return;
    // 描画からこの effect が走るまでの間に次を動かしていたら（負荷が高いと、その間に次の操作のイベントが届く）、
    // ここで見ている order と syncedFrom は古い。消すと次の楽観表示まで消えるので、次の描画の effect に任せる
    if (orderRef.current !== order) return;
    const ids = all.map((c) => c.id);
    // 手順 6: id の集合が食い違ったら、保存中でも DB の並びを出す
    if (!sameSet(ids, order)) {
      apply(null);
      return;
    }
    // 手順 5: 読み直しの後、購読値が order と一致したか、読み直しより後の購読値が届いたら購読値に戻す
    if (syncedFrom !== null && (all !== syncedFrom || sameSequence(ids, order))) apply(null);
  }, [all, order, syncedFrom, apply]);

  /**
   * DB を読み直し、結果を order にする（手順 4）。読み直しを始めた時点の購読値を syncedFrom に覚え、
   * これと別の購読値が届いたら購読値に戻す（手順 5）。読み直しの最中に購読値が変わったら（別のタブの保存）、
   * 結果がその保存より古いことがあるので、読み直しをやり直す
   */
  const reload = useCallback(
    (started: number) => {
      const from = allRef.current;
      deps.reload().then(
        (fresh) => {
          // 読み直しの間に次を動かしていたら、その保存の読み直しに任せる
          if (started !== generation.current) return;
          if (allRef.current !== from) {
            reload(started);
            return;
          }
          apply(
            fresh.map((c) => c.id),
            from ?? null,
          );
        },
        () => {
          if (started === generation.current) apply(null);
        },
      );
    },
    [apply, deps],
  );

  const settle = useCallback(
    (ok: boolean) => {
      pending.current -= 1;
      // 失敗ごとに出す（画面設計書 5.3 節）
      if (!ok) toast.error(SAVE_FAILED, { duration: 5000 });
      if (pending.current > 0) return;
      // 手順 3・4: 保存がすべて終わったら、失敗の有無を問わず DB を読み直して最終値に合流する。失敗した操作は
      // DB に入っていないので、結果が巻き戻した並びになる。購読値に戻すだけにすると、成功した保存の購読値が
      // まだ届いていないとき、その移動まで取り消したように見える。別のタブが先に並びを変えていても固まらない
      reload(generation.current);
    },
    [reload],
  );

  const move = useCallback(
    (id: string, toIndex: number) => {
      // 手順 1: 表示中の並びから次の並びを作る
      const base = orderRef.current ?? shownIdsRef.current;
      if (!base.includes(id)) return;
      const next = base.filter((x) => x !== id);
      next.splice(Math.min(Math.max(toIndex, 0), next.length), 0, id);
      apply(next);
      pending.current += 1;
      generation.current += 1;
      deps.move(id, toIndex).then(
        () => settle(true),
        () => settle(false),
      );
    },
    [apply, deps, settle],
  );

  return { shown, move };
}
