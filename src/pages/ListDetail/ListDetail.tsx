import { cn } from "cn";
import { useLiveQuery } from "dexie-react-hooks";
import { Copy, Download, ExternalLink, Pencil, Trash2 } from "lucide-react";
import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { ActionMenu } from "@/components/ActionMenu";
import { AppShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LoadErrorState } from "@/components/LoadErrorState";
import { NotFoundState } from "@/components/NotFoundState";
import { ProgressBar } from "@/components/ProgressBar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  deleteChecklist,
  duplicateChecklist,
  exportChecklist,
  getChecklist,
  resetChecklist,
  serializeExportFile,
  toggleItem,
} from "@/domain/checklists";
import { countProgress } from "@/domain/items";
import type { Checklist, ChecklistItem, ChecklistSubItem } from "@/domain/types";
import { type DueState, dueState, formatDateTime, formatDueDate } from "@/lib/date";
import { downloadTextFile } from "@/lib/download";
import { exportFileName } from "@/lib/exportFileName";
import { useToday } from "@/lib/useToday";

/**
 * 詳細画面（画面設計書 3.2 節、仕様書 5.2 節）。項目の表示とチェック・解除、リセット、複製、書き出し、削除を行う。
 */
export function ListDetail() {
  const { id = "" } = useParams();
  // 読み取りに失敗してもヘッダー（戻る）は残す
  return (
    <ErrorBoundary
      fallback={(error, reset) => (
        <AppShell backTo="/">
          <LoadErrorState error={error} onRetry={reset} />
        </AppShell>
      )}
    >
      <ListDetailContent id={id} />
    </ErrorBoundary>
  );
}

const SAVE_FAILED = "保存できませんでした。空き容量を確認してください";

function ListDetailContent({ id }: { id: string }) {
  const navigate = useNavigate();
  // 見つからないときは null にして、読み込み中（undefined）と区別する
  const checklist = useLiveQuery(async () => (await getChecklist(id)) ?? null, [id]);
  // 開いている確認ダイアログ
  const [confirming, setConfirming] = useState<"reset" | "delete" | null>(null);
  // 削除して一覧へ戻る途中は、購読が null を返しても「見つかりません」を出さない
  const [leaving, setLeaving] = useState(false);
  // リセットの確認ダイアログを閉じたら、フォーカスを進捗の横の「リセット」へ戻す（画面設計書 3.2 節・8 章）
  const resetButton = useRef<HTMLButtonElement>(null);

  const reset = async () => {
    setConfirming(null);
    try {
      await resetChecklist(id);
    } catch {
      toast.error(SAVE_FAILED, { duration: 5000 });
    }
  };

  // 複製（仕様書 5.2 節、FR-04）。チェック状態を引き継がない複製を作り、その詳細へ進む（履歴は積む。戻ると元の詳細）
  const duplicate = async () => {
    try {
      const copy = await duplicateChecklist(id);
      toast.success(`「${copy.title}」を複製しました`, { duration: 3000 });
      navigate(`/lists/${copy.id}`);
    } catch {
      toast.error(SAVE_FAILED, { duration: 5000 });
    }
  };

  // 書き出し（仕様書 4 章、FR-30・FR-31）。ファイル名はデータ設計書 5.4 節
  const exportFile = async () => {
    try {
      const file = await exportChecklist(id);
      downloadTextFile(
        exportFileName(file.checklist.title),
        serializeExportFile(file),
        "application/json",
      );
      toast.success("ファイルを書き出しました", { duration: 3000 });
    } catch {
      toast.error("書き出せませんでした", { duration: 5000 });
    }
  };

  const remove = async () => {
    setConfirming(null);
    try {
      await deleteChecklist(id);
      setLeaving(true);
      // 戻るで消えたリストに戻らないよう、履歴を置き換える
      navigate("/", { replace: true });
    } catch {
      toast.error(SAVE_FAILED, { duration: 5000 });
    }
  };

  return (
    <AppShell
      title={checklist?.title}
      backTo="/"
      actions={
        checklist && (
          <ActionMenu
            items={[
              {
                label: "編集",
                icon: <Pencil aria-hidden="true" />,
                onSelect: () => navigate(`/lists/${id}/edit`),
              },
              {
                label: "複製",
                icon: <Copy aria-hidden="true" />,
                onSelect: duplicate,
              },
              {
                label: "書き出し",
                icon: <Download aria-hidden="true" />,
                onSelect: exportFile,
              },
              {
                label: "削除",
                icon: <Trash2 aria-hidden="true" />,
                danger: true,
                movesFocus: true,
                onSelect: () => setConfirming("delete"),
              },
            ]}
          />
        )
      }
    >
      {/* 読み込み中は本文を描画しない。IndexedDB の読み取りは 200ms 以内に終わる前提（画面設計書 2.1 節） */}
      {checklist === null && !leaving && <NotFoundState />}
      {checklist && (
        <ChecklistView
          checklist={checklist}
          resetButton={resetButton}
          onReset={() => setConfirming("reset")}
        />
      )}
      {/* 文言は画面設計書 5.2 節 */}
      <ConfirmDialog
        open={confirming === "reset"}
        title="すべてのチェックを外しますか？"
        message="完了日時も消えます。項目はそのまま残ります。"
        confirmLabel="リセット"
        returnFocusTo={resetButton}
        onConfirm={reset}
        onCancel={() => setConfirming(null)}
      />
      <ConfirmDialog
        open={confirming === "delete"}
        title={`「${checklist?.title ?? ""}」を削除しますか？`}
        message="この操作は取り消せません。必要なら先に書き出してください。"
        confirmLabel="削除"
        danger
        onConfirm={remove}
        onCancel={() => setConfirming(null)}
      />
    </AppShell>
  );
}

/** 一時状態。settledAt は書き込みがすべて成功した時点の購読値の updatedAt（5.4 節の手順 4） */
type Optimistic = { value: boolean; settledAt?: string };

/** 子を持たない項目とサブ項目（チェック状態を実際に持つ行）を id で探す */
const findLeaf = (list: Checklist, id: string): ChecklistSubItem | undefined =>
  list.items.flatMap((item) => [item, ...item.children]).find((x) => x.id === id);

/** 押した行の値が変わる、子のない行の id。子を持つ項目ならその子すべて（5.4 節の 7） */
const leavesOf = (list: Checklist, id: string): string[] => {
  const item = list.items.find((i) => i.id === id);
  return item && item.children.length > 0 ? item.children.map((c) => c.id) : [id];
};

/**
 * チェックの楽観更新（画面設計書 5.4 節）。子のない行ごとに一時状態と進行中の書き込み数を持ち、
 * 書き込みが終わって購読値に反映されるまでは、一時状態を DB の値より優先して表示する。
 * 子を持つ項目を押したら toggleItem は 1 回だけ呼び、一時状態はその子すべてに置く（手順 7）。
 */
function useOptimisticToggle(checklist: Checklist) {
  const [optimistic, setOptimistic] = useState<ReadonlyMap<string, Optimistic>>(new Map());
  const pending = useRef(new Map<string, number>());
  const failed = useRef(new Set<string>());
  const latest = useRef(checklist);
  latest.current = checklist;

  const update = (change: (next: Map<string, Optimistic>) => void) =>
    setOptimistic((current) => {
      const next = new Map(current);
      change(next);
      return next;
    });

  /** 書き込み 1 回分の完了を、その書き込みで値が変わる行ごとに反映する（手順 3〜5） */
  const settle = (leaves: string[], ok: boolean) => {
    const done: string[] = [];
    for (const id of leaves) {
      if (!ok) failed.current.add(id);
      const rest = (pending.current.get(id) ?? 1) - 1;
      if (rest > 0) pending.current.set(id, rest);
      else {
        pending.current.delete(id);
        done.push(id);
      }
    }
    if (done.length === 0) return;
    // 失敗の記録は updater の外で取り出す。updater は StrictMode で二重に実行されることがあり、
    // 中で ref を書き換えると 2 回目が成功扱いになる
    const rollback = new Set(done.filter((id) => failed.current.delete(id)));
    // 成功時は、保存の完了が購読値の更新より先に届くことがあるので、反映済みでなければまだ消さない
    const snapshot = latest.current;
    update((next) => {
      for (const id of done) {
        const entry = next.get(id);
        // 失敗を含むときは直ちに DB の値へ巻き戻す
        if (rollback.has(id) || !entry) {
          next.delete(id);
          continue;
        }
        const leaf = findLeaf(snapshot, id);
        if (!leaf || leaf.checked === entry.value) next.delete(id);
        else next.set(id, { ...entry, settledAt: snapshot.updatedAt });
      }
    });
  };

  const toggle = (itemId: string, checked: boolean) => {
    const leaves = leavesOf(latest.current, itemId);
    update((next) => {
      for (const id of leaves) next.set(id, { value: checked });
    });
    for (const id of leaves) pending.current.set(id, (pending.current.get(id) ?? 0) + 1);
    toggleItem(checklist.id, itemId, checked).then(
      () => settle(leaves, true),
      () => {
        // トーストは書き込み（呼び出し）ごとに 1 回
        toast.error(SAVE_FAILED, { duration: 5000 });
        settle(leaves, false);
      },
    );
  };

  // 書き込みが反映された購読値、または後から別の書き込みがあった購読値が届いたら一時状態を捨てる
  useEffect(() => {
    setOptimistic((current) => {
      let next: Map<string, Optimistic> | undefined;
      for (const [id, entry] of current) {
        if (entry.settledAt === undefined) continue;
        const leaf = findLeaf(checklist, id);
        if (!leaf || leaf.checked === entry.value || checklist.updatedAt !== entry.settledAt) {
          next ??= new Map(current);
          next.delete(id);
        }
      }
      return next ?? current;
    });
  }, [checklist]);

  /** 子のない行の表示上の値 */
  const isChecked = (item: ChecklistItem | ChecklistSubItem) =>
    optimistic.get(item.id)?.value ?? item.checked;
  return { isChecked, toggle };
}

/** 行の表示上の状態。子を持つ項目は子の表示上の値から毎回求める（5.4 節の 7）。親の id には一時状態を持たない */
type RowChecked = boolean | "mixed";

function parentState(
  item: ChecklistItem,
  isChecked: (item: ChecklistSubItem) => boolean,
): { checked: RowChecked; progress?: { done: number; total: number } } {
  if (item.children.length === 0) return { checked: isChecked(item) };
  const done = item.children.filter(isChecked).length;
  const total = item.children.length;
  return {
    checked: done === total ? true : done === 0 ? false : "mixed",
    progress: { done, total },
  };
}

function ChecklistView({
  checklist,
  resetButton,
  onReset,
}: {
  checklist: Checklist;
  resetButton: RefObject<HTMLButtonElement | null>;
  onReset: () => void;
}) {
  const { isChecked, toggle } = useOptimisticToggle(checklist);
  const today = useToday();
  // 子を持たない項目とサブ項目だけを数える（要件 FR-07、データ設計書 4.4 節）。楽観更新中の値で数える
  const { done, total } = countProgress(checklist.items, isChecked);

  return (
    <div className="flex flex-col gap-4">
      {checklist.description !== "" && (
        // 空白のない長い文字列（URL など）も途中で折り返し、横スクロールを出さない
        <p data-testid="description" className="whitespace-pre-wrap wrap-anywhere">
          {checklist.description}
        </p>
      )}
      {checklist.tags.length > 0 && (
        <ul aria-label="タグ" className="flex flex-wrap gap-1">
          {checklist.tags.map((tag) => (
            <li key={tag} className="max-w-full">
              <Badge variant="secondary" className="max-w-full">
                <span className="truncate">{tag}</span>
              </Badge>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <ProgressBar done={done} total={total} />
        </div>
        {/* 「リセット」は進捗バーの右。外すチェックのない 0 件では出さない（画面設計書 3.2 節。Issue #127） */}
        {checklist.items.length > 0 && (
          <Button ref={resetButton} variant="outline" onClick={onReset}>
            リセット
          </Button>
        )}
      </div>
      {checklist.items.length === 0 ? (
        <p className="text-muted-foreground">
          項目がありません。操作メニューの「編集」から追加してください
        </p>
      ) : (
        <ul aria-label="項目" className="flex flex-col divide-y border-y">
          {checklist.items.map((item) => {
            const state = parentState(item, isChecked);
            return (
              <ItemRow
                key={item.id}
                item={item}
                checked={state.checked}
                childProgress={state.progress}
                today={today}
                onToggle={(checked) => toggle(item.id, checked)}
              >
                {item.children.length > 0 && (
                  // サブ項目は親の直下に字下げして並べる。32px（pl-8）は子のチェックボックスが親のタイトルの開始位置にそろう幅（画面設計書 3.2 節）
                  <ul aria-label={`「${item.title}」のサブ項目`} className="flex flex-col pl-8">
                    {item.children.map((child) => (
                      <ItemRow
                        key={child.id}
                        item={child}
                        checked={isChecked(child)}
                        today={today}
                        onToggle={(checked) => toggle(child.id, checked)}
                      />
                    ))}
                  </ul>
                )}
              </ItemRow>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const DUE_LABEL: Record<DueState, { text: string; className: string }> = {
  overdue: { text: "⚠ 期限超過", className: "text-destructive" },
  today: { text: "● 今日", className: "text-warning" },
  normal: { text: "期限", className: "text-muted-foreground" },
};

type ItemRowProps = {
  item: ChecklistItem | ChecklistSubItem;
  /** 楽観更新を反映した表示上の状態。mixed は子が一部だけチェック済みの親（中間表示） */
  checked: RowChecked;
  /** 子を持つ項目だけ。サブ項目の表示上の 完了数 / 総数 */
  childProgress?: { done: number; total: number };
  /** 期限の状態を判定する基準日（端末のローカル日付） */
  today: Date;
  onToggle: (checked: boolean) => void;
  /** 行の下に並べるもの（サブ項目のリスト） */
  children?: ReactNode;
};

/**
 * 詳細の項目行（画面設計書 3.2 節、4 章の ChecklistItemRow）。サブ項目にも同じ部品を使う。
 * 行全体を label にしてチェックの切り替え領域にする。リンクアイコンは label の外に置き、押してもチェックが変わらないようにする。
 */
function ItemRow({ item, checked, childProgress, today, onToggle, children }: ItemRowProps) {
  const titleId = useId();
  const detailsId = useId();
  const box = useRef<HTMLInputElement>(null);
  const done = checked === true;
  const due = dueState(item.dueDate, done, today);
  // 楽観更新中は DB の checkedAt がまだないことがある。そのときは完了日時の行を出さない
  const completedAt = done ? item.checkedAt : null;

  // 中間はネイティブの indeterminate で表す（画面設計書 8 章。aria-checked は付けない）。
  // 押すとブラウザが indeterminate を外すので、描画のたびに表示上の状態へ合わせ直す
  useEffect(() => {
    if (box.current) box.current.indeterminate = checked === "mixed";
  });

  return (
    <li className="flex flex-col">
      <div className="flex items-start gap-1">
        {/* min-w-0 がないと、空白のない長いタイトルやメモで行が画面幅を超える */}
        <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-start gap-3 py-3">
          <input
            ref={box}
            type="checkbox"
            // ブラウザ既定の outline の代わりに、他の部品と同じ --primary のリングを出す（画面設計書 8 章）。
            // outline-hidden は透明の outline を残すので、box-shadow が無効になる強制カラーモードでも位置が見える。
            // 中間の横線は Chrome では accent の明暗にかかわらず白で描かれ、ダークの --primary（明るい灰）の上では 1.26:1 で
            // 見えない。ダークの中間だけ accent を --ring（中間の灰）にし、横線と箱 4.7:1、箱と背景 4.2:1 にする（画面設計書 2.2 節）
            className="mt-0.5 size-5 shrink-0 accent-primary outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:indeterminate:accent-ring"
            checked={done}
            aria-labelledby={titleId}
            aria-describedby={detailsId}
            onChange={(event) => onToggle(event.target.checked)}
          />
          <span className="flex min-w-0 flex-col gap-1">
            <span
              id={titleId}
              className={cn("break-words", done && "text-muted-foreground line-through")}
            >
              {item.title}
            </span>
            <span id={detailsId} className="flex flex-col gap-1 text-sm">
              {childProgress && (
                // 子を持つ項目は 2 行目の先頭にサブ項目の 完了数 / 総数（画面設計書 3.2 節）
                <span className="text-muted-foreground tabular-nums">
                  {`${childProgress.done} / ${childProgress.total}`}
                </span>
              )}
              {completedAt && (
                <span className="text-muted-foreground">{`完了 ${formatDateTime(completedAt)}`}</span>
              )}
              {item.note !== "" && (
                <span className="whitespace-pre-wrap break-words">{item.note}</span>
              )}
              {item.dueDate && due && (
                <span className={DUE_LABEL[due].className}>
                  {`${DUE_LABEL[due].text} ${formatDueDate(item.dueDate, today)}`}
                </span>
              )}
            </span>
          </span>
        </label>
        {item.url && (
          <Button asChild variant="ghost" size="icon" className="mt-0.5">
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`「${item.title}」のリンクを開く`}
            >
              <ExternalLink aria-hidden="true" />
            </a>
          </Button>
        )}
      </div>
      {children}
    </li>
  );
}
