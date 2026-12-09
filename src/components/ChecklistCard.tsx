import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "cn";
import { GripVertical } from "lucide-react";
import { Link } from "react-router";
import { ActionMenu, type ActionMenuItem } from "@/components/ActionMenu";
import { ProgressBar } from "@/components/ProgressBar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { countProgress } from "@/domain/items";
import type { Checklist } from "@/domain/types";
import { formatDateTime } from "@/lib/date";

const MAX_TAGS = 3;

type Props = {
  checklist: Checklist;
  /** ドラッグハンドルを出して並び替えられるようにする（id はリストの id）。並び替えないときも SortableList の中に置く */
  sortable?: boolean;
  /** カードの「⋯」メニューの項目（上へ移動・下へ移動）。空または省略ならメニューを出さない */
  menu?: ActionMenuItem[];
};

/**
 * 一覧のカード（画面設計書 3.1 節、4 章の ChecklistCard）。
 * タイトルのリンクの ::after をカード全体に広げ、カードのどこを押しても詳細へ進む。
 * カードの中にメニューのボタンを置くため、カード全体を <a> にはしない（リンクの中にボタンを入れ子にできない）。
 * ハンドルとメニューはリンクの上に重ね、押してもリンクにならない
 */
export function ChecklistCard({ checklist, sortable = false, menu }: Props) {
  // 並び替えできないとき（検索・絞り込み中、1 件だけ）も同じ部品のまま無効にする。部品を分けると、
  // ハンドルが出たり消えたりするたびにカードを作り直し、リンクや「⋯」のフォーカスを失う。
  // 役割説明（aria-roledescription）の既定は英語の "sortable" なので日本語にする（要件 NFR-08、画面設計書 8 章）
  const drag = useSortable({
    id: checklist.id,
    disabled: !sortable,
    attributes: { roleDescription: "並び替えできるリスト" },
  });
  // 挿入位置の線。持ち上げたカードが上から来るなら自分の下、下から来るなら自分の上に出す（画面設計書 3.3 節）
  const insertion =
    drag.isOver && !drag.isDragging ? (drag.activeIndex < drag.index ? "after" : "before") : null;
  // 子を持たない項目とサブ項目だけを数える（要件 FR-07、データ設計書 4.4 節）
  const { done, total } = countProgress(checklist.items);
  const shownTags = checklist.tags.slice(0, MAX_TAGS);
  const hiddenTags = checklist.tags.length - shownTags.length;
  return (
    // isolate: リンクの ::after とメニューの重なり（z-10）をカードの中に閉じる。ないと、スクロールでヘッダーや
    // 右下の固定ボタンの下に来たメニューがそれらより前に出て、押したつもりの操作がメニューを開く
    <div
      ref={drag.setNodeRef}
      // 縦 1 列なので横には動かさない。拡大縮小もしない（カードの高さが違っても伸ばさない）
      style={{
        transform: CSS.Transform.toString(
          drag.transform ? { ...drag.transform, x: 0, scaleX: 1, scaleY: 1 } : null,
        ),
        transition: drag.transition,
      }}
      className={cn(
        "relative isolate flex gap-2 rounded-lg border bg-card p-4 text-card-foreground hover:bg-accent has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-primary has-[a:focus-visible]:ring-offset-2 has-[a:focus-visible]:ring-offset-background",
        drag.isDragging && "opacity-50",
        // 線はカードの間（12px）の中央に 2px。色は --primary（画面設計書 2.2 節）
        insertion === "before" &&
          "before:absolute before:inset-x-0 before:-top-[7px] before:h-0.5 before:bg-primary",
        insertion === "after" &&
          "after:absolute after:inset-x-0 after:-bottom-[7px] after:h-0.5 after:bg-primary",
      )}
    >
      {sortable && (
        // タイトルの行の左端。44px のボタンをタイトルの行（24px）の中央にそろえ、リンクの ::after より上に重ねる。
        // touch-none がないと、長押しの判定中にブラウザがスクロールを始めてしまう（ハンドル以外の場所は普通にスクロールできる）
        <div className="relative z-10 -my-2.5 -ml-2 shrink-0 self-start">
          <Button
            ref={drag.setActivatorNodeRef}
            variant="ghost"
            size="icon"
            aria-label={`${checklist.title} を並び替え`}
            className={cn("touch-none", drag.isDragging ? "cursor-grabbing" : "cursor-grab")}
            {...drag.attributes}
            {...drag.listeners}
          >
            <GripVertical aria-hidden="true" />
          </Button>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <h2 className="truncate text-base font-bold">
          <Link
            to={`/lists/${checklist.id}`}
            // フォーカスリングはカードの外周に出す（has-[a:focus-visible]）。forced-colors では透明の outline が位置を示す。
            // ::after は枠線まで覆い（-inset-px）、後に描かれる進捗バー（relative）より上、メニュー（z-10）より下に重ねる（z-1）
            className="outline-hidden after:absolute after:-inset-px after:z-1 after:rounded-lg after:content-['']"
          >
            {checklist.title}
          </Link>
        </h2>
        {checklist.tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {shownTags.map((tag) => (
              // 長いタグ（最大 30 文字）でもカード幅を超えないよう、幅を親に収めて溢れは … にする
              <Badge key={tag} variant="secondary" className="max-w-full">
                <span className="truncate">{tag}</span>
              </Badge>
            ))}
            {hiddenTags > 0 && <Badge variant="outline">{`+${hiddenTags}`}</Badge>}
          </div>
        )}
        <ProgressBar done={done} total={total} />
        <p className="text-sm text-muted-foreground">{`更新 ${formatDateTime(checklist.updatedAt)}`}</p>
      </div>
      {menu !== undefined && menu.length > 0 && (
        // タイトルの行の右端。44px のボタンをタイトルの行（24px）の中央にそろえ、リンクの ::after より上に重ねる
        <div className="relative z-10 -my-2.5 -mr-2 shrink-0 self-start">
          <ActionMenu label={`${checklist.title} の操作`} items={menu} />
        </div>
      )}
    </div>
  );
}
