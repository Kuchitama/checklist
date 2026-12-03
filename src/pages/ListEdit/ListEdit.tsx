import { arrayMove } from "@dnd-kit/sortable";
import { useLiveQuery } from "dexie-react-hooks";
import { Plus } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { useBlocker, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { AutoTextarea } from "@/components/AutoTextarea";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LoadErrorState } from "@/components/LoadErrorState";
import { NotFoundState } from "@/components/NotFoundState";
import { SortableList } from "@/components/SortableList";
import { TagInput, tagLimitError, toTag } from "@/components/TagInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createChecklist, getChecklist, updateChecklist } from "@/domain/checklists";
import { ChecklistValidationError } from "@/domain/errors";
import { normalizeChecklistInput } from "@/domain/normalize";
import { messageFor, validateChecklistInput } from "@/domain/schema";
import type {
  Checklist,
  ChecklistInput,
  ChecklistSubItem,
  ChecklistSubItemInput,
  ValidationIssue,
} from "@/domain/types";
import {
  ItemEditorRow,
  type ItemField,
  type ItemRowValue,
  type RowAction,
  type RowElement,
} from "./ItemEditorRow";

/**
 * 項目とサブ項目の行。画面の行の並びと段（depth）で親子を持つ（画面設計書 4 章の ItemEditorRow）。
 * 段 1 の行は、直前の段 0 の行のサブ項目。段の上げ下げは depth を変えるだけで済む。
 * key は React の描画とフォーカス移動のための画面内だけの識別子。
 * id は既存の項目・サブ項目だけが持つ（保存時にチェック状態を引き継ぐ。段を変えても同じ id を渡す。データ設計書 4.1 節）
 */
type Row = ItemRowValue & { key: string; id?: string; depth: 0 | 1 };

/** 段 0 の行と、そのサブ項目の行のまとまり */
type Group = { row: Row; children: Row[] };

/** 行の並びを、項目ごとのまとまりにする */
function groupsOf(rows: Row[]): Group[] {
  const groups: Group[] = [];
  for (const row of rows) {
    const last = groups.at(-1);
    if (row.depth === 1 && last) last.children.push(row);
    else groups.push({ row, children: [] });
  }
  return groups;
}

const flatten = (groups: Group[]): Row[] =>
  groups.flatMap((group) => [group.row, ...group.children]);

/** 行から入力欄の値だけを取り出す */
function fieldsOf({
  key: _key,
  depth: _depth,
  expanded: _expanded,
  dueDateInvalid: _dueDateInvalid,
  ...item
}: Row): ChecklistSubItemInput {
  return item;
}

/** 入力欄ごとのエラー文言。項目は行の key で引く（行の追加・削除で位置がずれても対応が崩れない） */
type Errors = {
  title?: string;
  description?: string;
  tags?: string;
  items?: string;
  rows: Record<string, Partial<Record<ItemField, string>>>;
};

const ITEM_FIELDS: ItemField[] = ["title", "note", "url", "dueDate"];

/** フォーカスを移す先。項目は行の key と欄の名前で指す */
type FocusTarget = { key: string; field: ItemField };

const NO_ERRORS: Errors = { rows: {} };

/** 画面の入力をドメインの入力にする。タグの未確定の入力は確定したものとして扱う（画面設計書 3.3 節） */
function toInput(
  title: string,
  description: string,
  tags: string[],
  tagDraft: string,
  rows: Row[],
): ChecklistInput {
  return {
    title,
    description,
    tags: commitTag(tags, tagDraft),
    items: groupsOf(rows).map((group) => ({
      ...fieldsOf(group.row),
      children: group.children.map(fieldsOf),
    })),
  };
}

/** 未確定の入力をタグ列に加える。空白だけなら無視し、重複は加えない */
function commitTag(tags: string[], draft: string): string[] {
  const value = toTag(draft);
  return value === null || tags.includes(value) ? tags : [...tags, value];
}

function rowsOf(checklist: Checklist): Row[] {
  const rowOf = (item: ChecklistSubItem, depth: 0 | 1): Row => ({
    key: item.id,
    id: item.id,
    depth,
    title: item.title,
    note: item.note,
    url: item.url,
    dueDate: item.dueDate,
    dueDateInvalid: false,
    // メモ・URL・期限のどれかに値があれば、初期状態で「詳細」を開く（画面設計書 3.3 節）
    expanded: item.note !== "" || item.url !== null || item.dueDate !== null,
  });
  return checklist.items.flatMap((item) => [
    rowOf(item, 0),
    ...item.children.map((child) => rowOf(child, 1)),
  ]);
}

/** 空の行 */
function emptyRow(depth: 0 | 1): Row {
  return {
    key: crypto.randomUUID(),
    depth,
    title: "",
    note: "",
    url: null,
    dueDate: null,
    dueDateInvalid: false,
    expanded: false,
  };
}

/** 段の操作を読み上げるときの行の呼び名。タイトルが空なら「項目」 */
const nameOf = (row: Row) => (row.title.trim() === "" ? "項目" : `「${row.title}」`);

/** 行 index の後ろに続く段 1 の行の、さらに後ろの位置（次の項目の位置か末尾）。段 0 ならサブ項目の後ろ、段 1 なら後ろの兄弟の後ろ */
function endOfGroup(rows: Row[], index: number): number {
  let end = index + 1;
  while (rows[end]?.depth === 1) end += 1;
  return end;
}

/**
 * 検証結果を入力欄ごとの文言に振り分ける。issues の項目の位置は保存しようとした時点の rows に対応する。
 * path は items.<i>.<欄> か items.<i>.children.<j>.<欄>（データ設計書 5.2 節）
 */
function toErrors(issues: ValidationIssue[], rows: Row[]): Errors {
  const errors: Errors = { rows: {} };
  const groups = groupsOf(rows);
  for (const issue of issues) {
    const [field, index] = issue.path;
    if (field === "title") errors.title ??= issue.message;
    else if (field === "description") errors.description ??= issue.message;
    else if (field === "tags") errors.tags ??= issue.message;
    else if (field === "items" && typeof index === "number") {
      const group = groups[index];
      const [, , part, childIndex, childField] = issue.path;
      const isChild = part === "children" && typeof childIndex === "number";
      const key = isChild ? group?.children[childIndex]?.key : group?.row.key;
      const target = (isChild ? childField : part) ?? "title";
      // id の不正（別の画面で消された項目など。データ設計書 4.1 節）は入力欄がないので、その行のタイトルに出す。
      // 欄を指さない違反と、サブ項目の一覧そのものの違反（どちらも画面からは起きない）も、その行のタイトルに出す
      const itemField = target === "id" || target === "children" ? "title" : target;
      if (key && typeof itemField === "string" && ITEM_FIELDS.includes(itemField as ItemField)) {
        errors.rows[key] ??= {};
        errors.rows[key][itemField as ItemField] ??= issue.message;
      }
    } else if (field === "items") errors.items ??= issue.message;
  }
  return errors;
}

/**
 * 新規作成（`#/lists/new`）と編集（`#/lists/:id/edit`）の画面（画面設計書 3.3 節、仕様書 5.3 節）。
 * タイトル・説明・タグと、項目（タイトル、補足メモ・URL・期限、並び順）を入力する。
 */
export function ListEdit() {
  const { id } = useParams();
  if (id === undefined) return <ListEditor mode="new" />;
  // 編集対象が変わったら読み込みと入力を作り直す（同じタブで別のリストの編集画面へ直接遷移した場合）
  return (
    <ErrorBoundary
      key={id}
      fallback={(error, reset) => (
        <AppShell backTo={`/lists/${id}`}>
          <LoadErrorState error={error} onRetry={reset} />
        </AppShell>
      )}
    >
      <ExistingListLoader id={id} />
    </ErrorBoundary>
  );
}

/** 既存リストを読み込んで編集画面に渡す。開いた時点の内容を初期値にし、編集中の購読更新では入力を上書きしない（7.1 節） */
function ExistingListLoader({ id }: { id: string }) {
  const checklist = useLiveQuery(async () => (await getChecklist(id)) ?? null, [id]);
  const initial = useRef<Checklist | null>(null);
  if (checklist && !initial.current) initial.current = checklist;

  if (initial.current) return <ListEditor mode="edit" checklist={initial.current} />;
  return (
    <AppShell backTo={`/lists/${id}`}>
      {/* 読み込み中は本文を描画しない。IndexedDB の読み取りは 200ms 以内に終わる前提（画面設計書 2.1 節） */}
      {checklist === null && <NotFoundState />}
    </AppShell>
  );
}

type EditorProps = { mode: "new" } | { mode: "edit"; checklist: Checklist };

function ListEditor(props: EditorProps) {
  const navigate = useNavigate();
  const checklist = props.mode === "edit" ? props.checklist : null;
  // 「変更あり」はこの初期値と比べて判定する（新規は空。画面設計書 7.1 節）
  const initialInput = toInput(
    checklist?.title ?? "",
    checklist?.description ?? "",
    checklist?.tags ?? [],
    "",
    checklist ? rowsOf(checklist) : [],
  );
  // キャンセルと「戻る」の行き先。新規は一覧、編集は詳細
  const backTo = checklist ? `/lists/${checklist.id}` : "/";

  const [title, setTitle] = useState(initialInput.title);
  const [description, setDescription] = useState(initialInput.description);
  const [tags, setTags] = useState(initialInput.tags);
  const [tagDraft, setTagDraft] = useState("");
  const [rows, setRows] = useState<Row[]>(() => (checklist ? rowsOf(checklist) : []));
  const [errors, setErrors] = useState<Errors>(NO_ERRORS);
  const [saving, setSaving] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const tagRef = useRef<HTMLInputElement>(null);
  const fieldRefs = useRef(new Map<string, HTMLElement>());
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const [focusTarget, setFocusTarget] = useState<FocusTarget | null>(null);
  // 段の上げ下げとメニューからの追加の結果を読み上げる（画面設計書 8 章）。
  // 同じ文言が続いても読み上げるよう、毎回 id を変えて要素を作り直す
  const [notice, setNoticeState] = useState({ id: 0, text: "" });
  const setNotice = (text: string) => setNoticeState((current) => ({ id: current.id + 1, text }));
  // 削除の確認を出している、サブ項目を持つ項目の行の key
  const [removing, setRemoving] = useState<string | null>(null);
  // 削除の確認を閉じた後のフォーカス先（確定なら直前の行のタイトルか「項目を追加」、キャンセルなら削除ボタン）
  const removeReturn = useRef<HTMLElement | null>(null);
  // 保存に成功したら、詳細への遷移を破棄確認で止めない
  const saved = useRef(false);

  const changed =
    JSON.stringify(normalizeChecklistInput(toInput(title, description, tags, tagDraft, rows))) !==
    JSON.stringify(normalizeChecklistInput(initialInput));

  // キャンセル、ヘッダーの「戻る」、ブラウザの戻る、リンク遷移のすべてで破棄確認を出す（画面設計書 7.1 節）
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      changed && !saved.current && currentLocation.pathname !== nextLocation.pathname,
  );

  // ページを閉じる・再読み込みには標準の離脱確認を出す
  useEffect(() => {
    if (!changed) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [changed]);

  // 行の追加やエラー表示の後、描画が終わってから目的の欄へフォーカスを移す（閉じていた「詳細」を開いた直後でも届く）
  useEffect(() => {
    if (focusTarget === null) return;
    fieldRefs.current.get(`${focusTarget.key}:${focusTarget.field}`)?.focus();
    setFocusTarget(null);
  }, [focusTarget]);

  /** 空行を rows の index の位置に足し、そのタイトルへフォーカスする */
  const insertRow = (index: number, depth: 0 | 1) => {
    const row = emptyRow(depth);
    setRows((current) => [...current.slice(0, index), row, ...current.slice(index)]);
    setFocusTarget({ key: row.key, field: "title" });
  };

  const updateRow = (key: string, patch: Partial<ItemRowValue>) => {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
    // 変えた欄のエラーを消す
    setErrors((current) => {
      const row = { ...current.rows[key] };
      for (const field of ITEM_FIELDS) if (field in patch) row[field] = undefined;
      return { ...current, rows: { ...current.rows, [key]: row } };
    });
  };

  const removeRows = (keys: string[]) => {
    setRows((current) => current.filter((row) => !keys.includes(row.key)));
    setErrors((current) => {
      const next = { ...current.rows };
      for (const key of keys) next[key] = {};
      return { ...current, items: undefined, rows: next };
    });
  };

  /** 削除ボタン。サブ項目を持つ項目は確認を出し、それ以外はすぐ消す（画面設計書 3.3 節） */
  const requestRemove = (index: number) => {
    const row = rows[index];
    if (!row) return;
    if (row.depth === 0 && rows[index + 1]?.depth === 1) setRemoving(row.key);
    else removeRows([row.key]);
  };

  const removingIndex = rows.findIndex((row) => row.key === removing);
  const removingRow = rows[removingIndex];
  const removingChildren =
    removingIndex < 0 ? [] : rows.slice(removingIndex + 1, endOfGroup(rows, removingIndex));

  const confirmRemove = () => {
    if (!removingRow) return;
    const previous = rows[removingIndex - 1];
    removeReturn.current =
      (previous && fieldRefs.current.get(`${previous.key}:title`)) || addButtonRef.current;
    removeRows([removingRow.key, ...removingChildren.map((row) => row.key)]);
    setRemoving(null);
  };

  const cancelRemove = () => {
    removeReturn.current = fieldRefs.current.get(`${removing}:remove`) ?? null;
    setRemoving(null);
  };

  /** 項目を from から to へ動かす。サブ項目も一緒に動く。エラーは行の key で引くので、並び替えても対応は崩れない */
  const moveGroup = (from: number, to: number) => {
    setRows((current) => flatten(arrayMove(groupsOf(current), from, to)));
  };

  /** 項目 parentKey のサブ項目を from から to へ動かす（同じ親の中だけ。要件 FR-16） */
  const moveChild = (parentKey: string, from: number, to: number) => {
    setRows((current) =>
      flatten(
        groupsOf(current).map((group) =>
          group.row.key === parentKey
            ? { ...group, children: arrayMove(group.children, from, to) }
            : group,
        ),
      ),
    );
  };

  /**
   * タイトルの Enter で同じ段の空行を足す。項目ならそのサブ項目の後ろ、サブ項目なら直下（画面設計書 3.3 節）。
   * IME の変換確定の Enter では足さない。Safari は isComposing が false で keyCode 229 になる（WebKit bug 165004）
   */
  const onTitleKeyDown = (event: KeyboardEvent<HTMLInputElement>, index: number) => {
    if (
      event.key !== "Enter" ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229
    ) {
      return;
    }
    event.preventDefault();
    const row = rows[index];
    if (!row) return;
    insertRow(row.depth === 1 ? index + 1 : endOfGroup(rows, index), row.depth);
  };

  /** 「⋯」メニューの操作。どの操作の後も、動かした行（追加なら新しい行）のタイトルへフォーカスし、結果を読み上げる */
  const onMenu = (index: number, action: RowAction) => {
    const row = rows[index];
    if (!row) return;
    if (action === "addChild") {
      insertRow(endOfGroup(rows, index), 1);
      setNotice("サブ項目を追加しました");
      return;
    }
    // 段を変えると、その行と、上げた行の後ろの兄弟（親が変わる）は別の列へ移って作り直され、
    // 日付欄の未完成の入力（value は空）が消える。そのまま期限なしで保存されないよう、段を変えずにその欄へエラーを出す
    const remounted =
      action === "indent" ? [row] : [row, ...rows.slice(index + 1, endOfGroup(rows, index))];
    const bad = remounted.find(hasBadDueInput);
    if (bad) {
      if (!bad.expanded) updateRow(bad.key, { expanded: true });
      setErrors((current) => ({
        ...current,
        rows: {
          ...current.rows,
          [bad.key]: { ...current.rows[bad.key], dueDate: messageFor("invalid_date", "期限") },
        },
      }));
      setFocusTarget({ key: bad.key, field: "dueDate" });
      return;
    }
    // 段 1 の行は直前の段 0 の行のサブ項目なので、depth を変えるだけで、
    // 下げた行は直前の項目の末尾のサブ項目に、上げた行は親の直後の項目になる（後ろの兄弟はそのサブ項目になる）
    const depth = action === "indent" ? 1 : 0;
    setRows((current) => current.map((r) => (r.key === row.key ? { ...r, depth } : r)));
    setFocusTarget({ key: row.key, field: "title" });
    setNotice(`${nameOf(row)}を 1 段${action === "indent" ? "下げ" : "上げ"}ました`);
  };

  /**
   * 最初のエラー欄（タイトル → 説明 → タグ → 項目の順。項目の中はタイトル → メモ → URL → 期限）にフォーカスを移す。
   * エラー欄が閉じた「詳細」の中にあれば、開いてからフォーカスする
   */
  const focusFirstError = (next: Errors) => {
    if (next.title) return titleRef.current?.focus();
    if (next.description) return descriptionRef.current?.focus();
    if (next.tags) return tagRef.current?.focus();
    for (const row of rows) {
      const field = ITEM_FIELDS.find((f) => next.rows[row.key]?.[f]);
      if (!field) continue;
      if (field !== "title" && !row.expanded) updateRow(row.key, { expanded: true });
      setFocusTarget({ key: row.key, field });
      return;
    }
  };

  /**
   * 日付欄に不正・未完成の入力が残っているか。欄が出ていればその時点のブラウザの判定を見る
   * （「詳細」を閉じて開き直すと未完成の入力は消えるので、記録した旗だけで判定すると止まり続ける）
   */
  const hasBadDueInput = (row: Row) => {
    const element = fieldRefs.current.get(`${row.key}:dueDate`);
    return element instanceof HTMLInputElement ? element.validity.badInput : row.dueDateInvalid;
  };

  const showIssues = (issues: ValidationIssue[]) => {
    const next = toErrors(issues, rows);
    setErrors(next);
    focusFirstError(next);
  };

  const save = async () => {
    if (saving) return;
    // 未確定のタグが上限を超えていたら、確定も保存もせず入力欄の直下にエラーを出す（入力は残す）
    const draftValue = toTag(tagDraft);
    const draftProblem = draftValue === null ? null : tagLimitError(tags, draftValue);
    if (draftProblem) {
      setErrors((current) => ({ ...current, tags: draftProblem }));
      tagRef.current?.focus();
      return;
    }
    // 不正・未完成の日付（value は空）を期限なしとして保存しないよう、その欄にエラーを出して止める
    const badDue = rows.filter(hasBadDueInput);
    if (badDue.length > 0) {
      const next: Errors = { rows: {} };
      for (const row of badDue)
        next.rows[row.key] = { dueDate: messageFor("invalid_date", "期限") };
      setErrors(next);
      focusFirstError(next);
      return;
    }
    const input = toInput(title, description, tags, tagDraft, rows);
    // 未確定のタグを確定した状態を画面にも反映する
    setTags(input.tags);
    setTagDraft("");
    const issues = validateChecklistInput(normalizeChecklistInput(input));
    if (issues.length > 0) {
      showIssues(issues);
      return;
    }
    setErrors(NO_ERRORS);
    setSaving(true);
    try {
      const result = checklist
        ? await updateChecklist(checklist.id, input)
        : await createChecklist(input);
      saved.current = true;
      // 戻るで作成・編集画面に戻らないよう、履歴を置き換える
      navigate(`/lists/${result.id}`, { replace: true });
    } catch (error) {
      setSaving(false);
      if (error instanceof ChecklistValidationError) {
        showIssues(error.issues);
        return;
      }
      toast.error("保存できませんでした。空き容量を確認してください", { duration: 5000 });
    }
  };

  const groups = groupsOf(rows);

  /** 項目とサブ項目の行に共通の props。index は rows の中の位置 */
  const rowProps = (row: Row, label: string) => {
    const index = rows.indexOf(row);
    return {
      rowKey: row.key,
      label,
      depth: row.depth,
      value: row,
      errors: errors.rows[row.key] ?? {},
      registerRef: (field: RowElement, element: HTMLElement | null) => {
        const name = `${row.key}:${field}`;
        if (element) fieldRefs.current.set(name, element);
        else fieldRefs.current.delete(name);
      },
      onChange: (patch: Partial<ItemRowValue>) => updateRow(row.key, patch),
      onRemove: () => requestRemove(index),
      onMenu: (action: RowAction) => onMenu(index, action),
      onTitleKeyDown: (event: KeyboardEvent<HTMLInputElement>) => onTitleKeyDown(event, index),
    };
  };

  return (
    <AppShell
      title={checklist ? "リストを編集" : "新しいリスト"}
      backTo={backTo}
      actions={
        <Button onClick={save} disabled={saving}>
          保存
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Label htmlFor="list-title">
            タイトル<span aria-hidden="true"> *</span>
          </Label>
          {/* 文字数はコードポイントで数えるため maxLength は付けない（画面設計書 3.3 節） */}
          <Input
            id="list-title"
            ref={titleRef}
            value={title}
            required
            aria-invalid={errors.title ? true : undefined}
            aria-describedby={errors.title ? "list-title-error" : undefined}
            onChange={(event) => {
              setTitle(event.target.value);
              setErrors((current) => ({ ...current, title: undefined }));
            }}
          />
          {errors.title && <FieldError id="list-title-error">{errors.title}</FieldError>}
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="list-description">説明</Label>
          <AutoTextarea
            id="list-description"
            ref={descriptionRef}
            value={description}
            minRows={2}
            maxRows={10}
            aria-invalid={errors.description ? true : undefined}
            aria-describedby={errors.description ? "list-description-error" : undefined}
            onChange={(event) => {
              setDescription(event.target.value);
              setErrors((current) => ({ ...current, description: undefined }));
            }}
          />
          {errors.description && (
            <FieldError id="list-description-error">{errors.description}</FieldError>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="list-tags">タグ</Label>
          <TagInput
            id="list-tags"
            inputRef={tagRef}
            tags={tags}
            draft={tagDraft}
            error={errors.tags}
            onTagsChange={(next) => {
              setTags(next);
              setErrors((current) => ({ ...current, tags: undefined }));
            }}
            onDraftChange={(next) => {
              setTagDraft(next);
              setErrors((current) => ({ ...current, tags: undefined }));
            }}
          />
        </div>

        <section aria-labelledby="items-heading" className="flex flex-col gap-2">
          <h2 id="items-heading" className="text-sm font-medium">
            項目
          </h2>
          {/*
            並び順は rows の順。「変更あり」の判定（changed）にも順序と段が効く。
            項目の列と、項目ごとのサブ項目の列で別々に並び替える（列をまたいだ移動はしない。要件 FR-16）
          */}
          <SortableList ids={groups.map((group) => group.row.key)} onReorder={moveGroup}>
            <ul className="flex flex-col gap-3">
              {groups.map((group, groupIndex) => {
                const label = `項目 ${groupIndex + 1}`;
                return (
                  <ItemEditorRow
                    key={group.row.key}
                    {...rowProps(group.row, label)}
                    // 先頭の項目と、サブ項目を持つ項目は下げられない（サブ項目の下にサブ項目を置かない）
                    menu={
                      groupIndex > 0 && group.children.length === 0
                        ? ["addChild", "indent"]
                        : ["addChild"]
                    }
                  >
                    {group.children.length > 0 && (
                      <SortableList
                        ids={group.children.map((child) => child.key)}
                        onReorder={(from, to) => moveChild(group.row.key, from, to)}
                        label="サブ項目"
                        statusLabel={`${label} のサブ項目の並び替え`}
                      >
                        {/* 字下げ 24px（画面設計書 3.3 節） */}
                        <ul aria-label={`${label} のサブ項目`} className="flex flex-col gap-3 pl-6">
                          {group.children.map((child, childIndex) => (
                            <ItemEditorRow
                              key={child.key}
                              {...rowProps(child, `${label} のサブ項目 ${childIndex + 1}`)}
                              menu={["outdent"]}
                            />
                          ))}
                        </ul>
                      </SortableList>
                    )}
                  </ItemEditorRow>
                );
              })}
            </ul>
          </SortableList>
          {errors.items && <FieldError id="items-error">{errors.items}</FieldError>}
          <p
            role="status"
            aria-label="項目の操作"
            aria-live="polite"
            aria-atomic="true"
            className="sr-only"
          >
            <span key={notice.id}>{notice.text}</span>
          </p>
          <Button
            ref={addButtonRef}
            variant="outline"
            className="self-start"
            onClick={() => insertRow(rows.length, 0)}
          >
            <Plus aria-hidden="true" />
            項目を追加
          </Button>
        </section>

        <Button variant="outline" className="self-start" onClick={() => navigate(backTo)}>
          キャンセル
        </Button>
      </div>

      {/* 文言は画面設計書 5.2 節 */}
      <ConfirmDialog
        open={removingRow !== undefined}
        title={
          removingRow && removingRow.title.trim() !== ""
            ? `「${removingRow.title}」を削除しますか？`
            : "この項目を削除しますか？"
        }
        message={`サブ項目 ${removingChildren.length} 件も削除されます。`}
        confirmLabel="削除"
        danger
        returnFocusTo={removeReturn}
        onConfirm={confirmRemove}
        onCancel={cancelRemove}
      />
      <ConfirmDialog
        open={blocker.state === "blocked"}
        title="変更を破棄しますか？"
        message="保存していない変更は失われます。"
        confirmLabel="破棄"
        danger
        onConfirm={() => blocker.proceed?.()}
        onCancel={() => {
          if (blocker.state === "blocked") blocker.reset();
        }}
      />
    </AppShell>
  );
}

function FieldError({ id, children }: { id: string; children: string }) {
  return (
    <p id={id} className="text-sm text-destructive">
      {children}
    </p>
  );
}
