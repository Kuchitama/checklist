import { useLiveQuery } from "dexie-react-hooks";
import { ArrowDown, ArrowUp, FileUp, Plus, Settings as SettingsIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import type { ActionMenuItem } from "@/components/ActionMenu";
import { AppShell } from "@/components/AppShell";
import { ChecklistCard } from "@/components/ChecklistCard";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LoadErrorState } from "@/components/LoadErrorState";
import { SearchBox } from "@/components/SearchBox";
import { SortableList } from "@/components/SortableList";
import { TagFilter } from "@/components/TagFilter";
import { Button } from "@/components/ui/button";
import { listChecklists, searchChecklists } from "@/domain/checklists";
import type { Checklist } from "@/domain/types";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import { useListOrder } from "./useListOrder";

/**
 * 一覧画面（画面設計書 3.1 節）。検索とタグで絞り込める（併用は AND）。
 */
export function ListIndex() {
  return (
    <AppShell
      actions={
        // ヘッダー右端の歯車（画面設計書 2.1 節）
        <Button asChild variant="ghost" size="icon" className="-mr-2">
          <Link to="/settings" aria-label="設定">
            <SettingsIcon aria-hidden="true" />
          </Link>
        </Button>
      }
    >
      <ErrorBoundary fallback={(error, reset) => <LoadErrorState error={error} onRetry={reset} />}>
        <ListIndexContent />
      </ErrorBoundary>
    </AppShell>
  );
}

function NewChecklistButton({ className }: { className?: string }) {
  return (
    <Button asChild size="lg" className={className}>
      <Link to="/lists/new">
        <Plus aria-hidden="true" />
        新規作成
      </Link>
    </Button>
  );
}

/** 読み込み画面への導線（副ボタン）。空状態では文言を「ファイルを読み込む」にする（画面設計書 3.1 節） */
function ImportButton({ label, className }: { label: string; className?: string }) {
  return (
    <Button asChild size="lg" variant="secondary" className={className}>
      <Link to="/import">
        <FileUp aria-hidden="true" />
        {label}
      </Link>
    </Button>
  );
}

/** 検索の入力を待つ時間（画面設計書 3.1 節） */
const SEARCH_DEBOUNCE_MS = 150;

/** タグの並び順: 五十音・アルファベット順（画面設計書 3.1 節）。ja ロケールの照合で、英字が先、かなが後になる */
const tagCollator = new Intl.Collator("ja");

/** 全リストに存在するタグを重複なく並べる */
function collectTags(checklists: Checklist[]): string[] {
  return [...new Set(checklists.flatMap((c) => c.tags))].sort(tagCollator.compare);
}

function ListIndexContent() {
  const [query, setQuery] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  // 入力を 150ms 待ってから検索する。検索語とタグは画面の状態だけに持ち、URL には持たない
  const debouncedQuery = useDebouncedValue(query, SEARCH_DEBOUNCE_MS);
  // 全件（空状態の判定とタグ列）と検索結果を別に購読する。どちらも DB の変更に追従する
  const all = useLiveQuery(listChecklists, []);
  const tags = useMemo(() => collectTags(all ?? []), [all]);
  // リストの編集で消えたタグは選択から外す（画面設計書 3.1 節。チップ列は現在のタグから作り直す）
  useEffect(() => {
    setSelectedTags((current) => {
      const kept = current.filter((tag) => tags.includes(tag));
      return kept.length === current.length ? current : kept;
    });
  }, [tags]);
  const tagKey = selectedTags.join("\u0000");
  const checklists = useLiveQuery(
    () => searchChecklists(debouncedQuery, selectedTags),
    // 配列は毎回別の参照になるので、結合した文字列を依存にする
    [debouncedQuery, tagKey],
  );
  const toggleTag = (tag: string) =>
    setSelectedTags((current) =>
      current.includes(tag) ? current.filter((t) => t !== tag) : [...current, tag],
    );
  // 並び替えの楽観更新（画面設計書 5.5 節）。全件の購読値に対して行う
  const { shown, move } = useListOrder(all);
  // 並び替えの結果の読み上げ（画面設計書 8 章）。同じ文言が続いても読み上げるよう、毎回 id を変えて要素を作り直す
  const [notice, setNoticeState] = useState({ id: 0, text: "" });

  // 検索・絞り込み中（画面設計書 3.1 節）。検索語はデバウンス前の入力とデバウンス後の値の両方を見る（空白だけは空）
  const filtering = query.trim() !== "" || debouncedQuery.trim() !== "" || selectedTags.length > 0;
  // 絞り込んでいない間は、表示も全件の購読値から作る。検索を消した直後は検索結果の購読値がまだ絞り込んだ結果のことがあり、
  // その表示で動かすと toIndex（全件での位置）と表示の位置が食い違うため（3.1 節）
  const visible = filtering ? checklists : shown;

  // 読み込み中は何も描画しない。IndexedDB の読み取りは 200ms 以内に終わる前提（画面設計書 2.1 節）
  if (all === undefined || visible === undefined) return null;

  if (all.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 py-12">
        <p className="text-muted-foreground">まだチェックリストがありません</p>
        <div className="flex flex-wrap justify-center gap-2">
          <NewChecklistButton />
          <ImportButton label="ファイルを読み込む" />
        </div>
      </div>
    );
  }

  const trimmedQuery = debouncedQuery.trim();
  // 並び替えは、絞り込んでおらず 2 件以上あるときだけ（3.1 節）
  const sortable = !filtering && all.length >= 2;
  const moveTo = (checklist: Checklist, toIndex: number) => {
    move(checklist.id, toIndex);
    setNoticeState((current) => ({
      id: current.id + 1,
      text: `「${checklist.title}」を ${toIndex + 1} 番目に移動しました`,
    }));
  };
  // カードの「⋯」の項目。先頭には「上へ移動」、末尾には「下へ移動」を出さない（使えない操作は出さない）
  const menuFor = (checklist: Checklist, index: number): ActionMenuItem[] => [
    ...(index > 0
      ? [
          {
            label: "上へ移動",
            icon: <ArrowUp aria-hidden="true" />,
            onSelect: () => moveTo(checklist, index - 1),
          },
        ]
      : []),
    ...(index < visible.length - 1
      ? [
          {
            label: "下へ移動",
            icon: <ArrowDown aria-hidden="true" />,
            onSelect: () => moveTo(checklist, index + 1),
          },
        ]
      : []),
  ];
  return (
    <div className="flex flex-col gap-4">
      <SearchBox value={query} onChange={setQuery} />
      <TagFilter tags={tags} selected={selectedTags} onToggle={toggleTag} />
      {filtering && all.length > 1 && (
        // タグチップ列の下（タグがなければ検索ボックスの下）。文言は画面設計書 6.3 節
        <p className="text-sm text-muted-foreground">検索・絞り込み中は並び替えできません</p>
      )}
      {visible.length === 0 ? (
        // 文言は画面設計書 6.3 節。検索語があればそちらを優先する。空白のない長い検索語も折り返し、横スクロールを出さない
        <p className="py-12 text-center text-muted-foreground wrap-anywhere">
          {trimmedQuery !== ""
            ? `「${trimmedQuery}」に一致するリストはありません`
            : "選択したタグを持つリストはありません"}
        </p>
      ) : (
        // ドラッグの並び替え（画面設計書 3.1 節）。絞り込み中も包んだままにし（カードは sortable にせず、ハンドルを出さない）、
        // 条件が変わっても一覧を作り直さない。置いた結果の読み上げは SortableList の「リストの並び替え」が行う
        <SortableList
          ids={visible.map((checklist) => checklist.id)}
          onReorder={(from, to) => {
            const moved = visible[from];
            if (moved) move(moved.id, to);
          }}
          label="リスト"
          statusLabel="リストの並び替え"
        >
          {/* 右下の固定ボタンに最後のカードが隠れないよう、下に余白を取る */}
          <ul aria-label="チェックリスト一覧" className="flex flex-col gap-3 pb-20">
            {visible.map((checklist, index) => (
              <li key={checklist.id}>
                <ChecklistCard
                  checklist={checklist}
                  sortable={sortable}
                  menu={sortable ? menuFor(checklist, index) : undefined}
                />
              </li>
            ))}
          </ul>
        </SortableList>
      )}
      <p
        role="status"
        aria-label="リストの操作"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        <span key={notice.id}>{notice.text}</span>
      </p>
      <div className="fixed right-4 bottom-4 flex gap-2">
        <ImportButton label="読み込み" className="shadow-lg" />
        <NewChecklistButton className="shadow-lg" />
      </div>
    </div>
  );
}
