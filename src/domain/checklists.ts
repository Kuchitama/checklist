/**
 * ドメイン層の API（仕様書 6 章、データ設計書 4 章）。
 * UI からの読み書きはここを通し、Dexie を直接触るのはこのモジュールだけにする。
 */
import { db } from "@/db";
import { ChecklistNotFoundError, ChecklistValidationError } from "./errors";
import { syncParent } from "./items";
import { normalizeChecklistInput } from "./normalize";
import { cpLength, messageFor, validateChecklistInput } from "./schema";
import { removeSettings } from "./settings";
import type {
  Checklist,
  ChecklistInput,
  ChecklistItem,
  ChecklistSubItem,
  ExportFile,
  ExportSubItem,
  ValidationIssue,
} from "./types";

const now = () => new Date().toISOString();

type ItemContent = Pick<ChecklistSubItem, "title" | "note" | "url" | "dueDate">;

/** 新しい id を振った未完了のサブ項目 */
const freshSubItem = (item: ItemContent): ChecklistSubItem => ({
  id: crypto.randomUUID(),
  title: item.title,
  note: item.note,
  url: item.url,
  dueDate: item.dueDate,
  checked: false,
  checkedAt: null,
});

/** 新しい id を振った未完了の項目。サブ項目も親子関係と順序を保って新しい id にする（データ設計書 4 章） */
const freshItem = (item: ItemContent & { children: ItemContent[] }): ChecklistItem =>
  syncParent({ ...freshSubItem(item), children: item.children.map(freshSubItem) });

/**
 * position を持つか。M7 より前の版のタブが v3 への移行の後に作ったリストは持たない
 * （Dexie 4 は宣言より新しい版の DB も開くため。データ設計書 4.5 節、Issue #118）
 */
const hasPosition = (list: Checklist) =>
  typeof list.position === "number" && Number.isFinite(list.position);

const byUpdatedDesc = (a: Checklist, b: Checklist) =>
  a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0;

/**
 * 一覧の並び（データ設計書 4.5 節）。position の昇順。position のないリストは先頭に updatedAt の降順で置く。
 * 同じ値は不変条件で起きないが、壊れたデータでも順が揺れないよう updatedAt の降順、さらに id の昇順で決める。
 * id の昇順は比べない: toArray は主キー（id）の昇順で返し、sort は安定なので、そのまま残る
 */
const byPosition = (a: Checklist, b: Checklist) => {
  const placedA = hasPosition(a);
  const placedB = hasPosition(b);
  if (placedA !== placedB) return placedA ? 1 : -1;
  return (placedA ? a.position - b.position : 0) || byUpdatedDesc(a, b);
};

/**
 * すべてのリストを一覧の並び（データ設計書 4.5 節）で返す。
 * orderBy("position") は position のないリストを含めないので、全件を読んで並べる
 */
export async function listChecklists(): Promise<Checklist[]> {
  const lists = await db.checklists.toArray();
  return lists.sort(byPosition);
}

/**
 * 新しいリスト（新規作成、複製、読み込み）の position。全リストの最小値より 1 小さい値で、0 件なら 0（データ設計書 4.5 節）。
 * 書き込みと同じ rw トランザクションの中で呼び、並行に作っても値が重ならないようにする。ほかのリストは書き換えない。
 * 例外は position のないリストで、今の並びのまま値を振る（Issue #118）
 */
async function topPosition(): Promise<number> {
  const lists = await listChecklists();
  const placed = lists.filter(hasPosition);
  let top = placed.length > 0 ? Math.min(...placed.map((list) => list.position)) : 0;
  // position のないリスト（先頭に並んでいる）に、今の並びのまま値を振る。新しいリストはさらにその上に置く（Issue #118）
  const missing = lists.filter((list) => !hasPosition(list)).reverse();
  for (const list of missing) {
    top -= 1;
    await db.checklists.update(list.id, { position: top });
  }
  return lists.length === 0 ? 0 : top - 1;
}

/** id のリストを返す。見つからなければ undefined（例外にしない） */
export async function getChecklist(id: string): Promise<Checklist | undefined> {
  return db.checklists.get(id);
}

/**
 * 入力を正規化・検証して新しいリストを保存する。項目の id は入力に関係なく採番し直す。
 * 検証に通らなければ ChecklistValidationError を投げ、何も保存しない。
 */
export async function createChecklist(input: ChecklistInput): Promise<Checklist> {
  const normalized = normalizeChecklistInput(input);
  const issues = validateChecklistInput(normalized);
  if (issues.length > 0) throw new ChecklistValidationError(issues);

  const timestamp = now();
  return db.transaction("rw", db.checklists, async () => {
    const checklist: Checklist = {
      id: crypto.randomUUID(),
      title: normalized.title,
      description: normalized.description,
      tags: normalized.tags,
      items: normalized.items.map(freshItem),
      createdAt: timestamp,
      updatedAt: timestamp,
      // 新しいリストは一覧の先頭に置く（要件 FR-08）
      position: await topPosition(),
    };
    await db.checklists.add(checklist);
    return checklist;
  });
}

/**
 * 既存のリストを入力で置き換える（データ設計書 4 章）。項目はデータ設計書 4.1 節の規則でマージし、
 * id を持つ既存項目は checked / checkedAt を引き継ぐ。読み取りから書き込みまでを 1 トランザクションで行う。
 * 検証に通らなければ ChecklistValidationError、リストがなければ ChecklistNotFoundError を投げ、何も保存しない。
 */
export async function updateChecklist(id: string, input: ChecklistInput): Promise<Checklist> {
  const normalized = normalizeChecklistInput(input);
  const issues = validateChecklistInput(normalized);
  if (issues.length > 0) throw new ChecklistValidationError(issues);

  return db.transaction("rw", db.checklists, async () => {
    const current = await db.checklists.get(id);
    if (!current) throw new ChecklistNotFoundError(`リストがありません: ${id}`);

    // 既存の項目とサブ項目を合わせた全体から id で引く。段を上げ下げしても同じ id で見つかる（4.1 節）
    const existing = new Map<string, ChecklistSubItem>(
      current.items.flatMap((item) => [item, ...item.children].map((x) => [x.id, x] as const)),
    );
    const seen = new Set<string>();
    const unknown: ValidationIssue[] = [];
    const merge = (item: ItemContent & { id?: string }, path: (string | number)[]) => {
      const previous = item.id === undefined ? undefined : existing.get(item.id);
      // 既存にない id や同じ id の繰り返しは、編集画面の改変か古い画面からの保存。拒否して読み込み直してもらう（4.1 節の 3）
      const invalid = item.id !== undefined && (!previous || seen.has(item.id));
      if (item.id !== undefined) seen.add(item.id);
      if (invalid) {
        unknown.push({
          path: [...path, "id"],
          code: "unknown_id",
          message: messageFor("unknown_id", undefined),
        });
      }
      return {
        id: previous?.id ?? crypto.randomUUID(),
        title: item.title,
        note: item.note,
        url: item.url,
        dueDate: item.dueDate,
        checked: previous?.checked ?? false,
        checkedAt: previous?.checkedAt ?? null,
      };
    };
    // 項目 → その children の順に処理し、最後に親の状態を子から決め直す（4.1 節の 6）
    const items: ChecklistItem[] = normalized.items.map((item, i) => {
      const parent = merge(item, ["items", i]);
      const children = item.children.map((child, j) => merge(child, ["items", i, "children", j]));
      return syncParent({ ...parent, children });
    });
    if (unknown.length > 0) throw new ChecklistValidationError(unknown);

    const checklist: Checklist = {
      ...current,
      title: normalized.title,
      description: normalized.description,
      tags: normalized.tags,
      items,
      updatedAt: now(),
    };
    await db.checklists.put(checklist);
    return checklist;
  });
}

/**
 * 項目またはサブ項目のチェック状態を変える（データ設計書 4.4 節）。checkedAt は checked なら現在時刻、外したら null。
 * 子を持つ項目は、引数の値どおりに子をそろえる（true は未チェックの子だけを今の時刻でチェックし、false はすべて外す。反転しない）。
 * どの場合も最後に親の状態を子から決め直す。
 * 読み取りから書き込みまでを 1 トランザクションで行い、連打や並行呼び出しで更新を失わない（データ設計書 3.2 節）。
 */
export async function toggleItem(listId: string, itemId: string, checked: boolean): Promise<void> {
  await db.transaction("rw", db.checklists, async () => {
    const list = await db.checklists.get(listId);
    if (!list) throw new ChecklistNotFoundError(`リストがありません: ${listId}`);
    const found = list.items.some(
      (item) => item.id === itemId || item.children.some((child) => child.id === itemId),
    );
    if (!found) throw new ChecklistNotFoundError(`項目がありません: ${itemId}`);

    const timestamp = now();
    const set = <T extends ChecklistSubItem>(x: T): T =>
      // 既にチェック済みのものを true にするときは checkedAt を変えない（親から子をそろえるとき）
      checked && x.checked ? x : { ...x, checked, checkedAt: checked ? timestamp : null };
    const items = list.items.map((item) => {
      if (item.id === itemId) {
        return item.children.length === 0
          ? { ...item, checked, checkedAt: checked ? timestamp : null }
          : syncParent({ ...item, children: item.children.map(set) });
      }
      if (!item.children.some((child) => child.id === itemId)) return item;
      return syncParent({
        ...item,
        children: item.children.map((child) =>
          child.id === itemId
            ? { ...child, checked, checkedAt: checked ? timestamp : null }
            : child,
        ),
      });
    });
    await db.checklists.put({ ...list, items, updatedAt: timestamp });
  });
}

/** 全項目・全サブ項目のチェックを外す。項目の数・順序・内容と親子関係は変えない */
export async function resetChecklist(id: string): Promise<void> {
  await db.transaction("rw", db.checklists, async () => {
    const list = await db.checklists.get(id);
    if (!list) throw new ChecklistNotFoundError(`リストがありません: ${id}`);
    const unchecked = <T extends ChecklistSubItem>(x: T): T => ({
      ...x,
      checked: false,
      checkedAt: null,
    });
    await db.checklists.put({
      ...list,
      items: list.items.map((item) =>
        syncParent(unchecked({ ...item, children: item.children.map(unchecked) })),
      ),
      updatedAt: now(),
    });
  });
}

/** リストを削除する。存在しなくても成功扱い（冪等） */
export async function deleteChecklist(id: string): Promise<void> {
  await db.checklists.delete(id);
}

/**
 * リストを書き出しファイルの形にする（仕様書 4 章、データ設計書 5.1 節）。
 * id・createdAt・updatedAt・checked・checkedAt と項目・サブ項目の id は含めない（FR-31）。項目とサブ項目の順序と親子関係はそのまま。
 */
export async function exportChecklist(id: string): Promise<ExportFile> {
  const checklist = await db.checklists.get(id);
  if (!checklist) throw new ChecklistNotFoundError(`リストがありません: ${id}`);
  return {
    format: "checklist-export",
    version: 2,
    exportedAt: now(),
    checklist: {
      title: checklist.title,
      description: checklist.description,
      tags: checklist.tags,
      items: checklist.items.map((item) => ({
        ...exportSubItem(item),
        children: item.children.map(exportSubItem),
      })),
    },
  };
}

/** 書き出しファイルの文字列。2 スペース整形（データ設計書 5.3 節の上限の根拠はこの整形を前提にしている）、末尾に改行 */
export function serializeExportFile(file: ExportFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}

/**
/** 書き出す項目・サブ項目の内容。id とチェック状態は含めない（FR-31） */
const exportSubItem = (item: ChecklistSubItem): ExportSubItem => ({
  title: item.title,
  note: item.note,
  url: item.url,
  dueDate: item.dueDate,
});

/**
 * 解析済みの読み込みファイルを新しいリストとして保存する（仕様書 4.3 節、FR-32〜34）。
 * 新しい id と項目・サブ項目の id を採番し（親子関係と順序は保つ）、checked=false、checkedAt=null、createdAt=updatedAt=現在時刻にする。
 * 同名のリストがあっても上書きせず、常に新規に追加する。正規化・検証は createChecklist と同じ。
 */
export async function importChecklist(file: ExportFile): Promise<Checklist> {
  return createChecklist(file.checklist);
}

const COPY_SUFFIX = " のコピー";
const MAX_TITLE = 100;

/** 複製時のタイトル（データ設計書 4.2 節）。接尾辞込みで 100 文字を超えるなら、元の先頭を切って収める */
export function duplicateTitle(title: string): string {
  const limit = MAX_TITLE - cpLength(COPY_SUFFIX);
  const base = cpLength(title) > limit ? Array.from(title).slice(0, limit).join("") : title;
  return `${base.trim()}${COPY_SUFFIX}`;
}

/**
 * リストを複製する（仕様書 5.2 節、データ設計書 4 章、FR-04）。
 * 新しい id と項目の id を採番し、チェック状態は引き継がない。元のリストは変えない。
 */
export async function duplicateChecklist(id: string): Promise<Checklist> {
  return db.transaction("rw", db.checklists, async () => {
    const source = await db.checklists.get(id);
    if (!source) throw new ChecklistNotFoundError(`リストがありません: ${id}`);
    const timestamp = now();
    const copy: Checklist = {
      id: crypto.randomUUID(),
      title: duplicateTitle(source.title),
      description: source.description,
      tags: [...source.tags],
      items: source.items.map(freshItem),
      createdAt: timestamp,
      updatedAt: timestamp,
      // 元のリストの位置にかかわらず先頭に置く（要件 FR-08）
      position: await topPosition(),
    };
    await db.checklists.add(copy);
    return copy;
  });
}

/**
 * リストを一覧の toIndex 番目（0 始まり。動かした後の位置）へ動かす（仕様書 6 章、データ設計書 4.5 節、要件 FR-08）。
 * toIndex は 0 以上 件数 − 1 以下に丸め、整数でなければ切り捨てる。並び全体に 0, 1, 2, … を振り直し、
 * 値が変わるリストの position だけを書く（updatedAt を含むほかの欄は変えない）。今の位置と同じなら何も書かない。
 * 読み取りから書き込みまでを 1 トランザクションで行い、続けて呼ぶと呼んだ順に実行される（画面設計書 5.5 節）。
 * リストがなければ ChecklistNotFoundError を投げる
 */
export async function moveChecklist(id: string, toIndex: number): Promise<void> {
  await db.transaction("rw", db.checklists, async () => {
    const lists = await listChecklists();
    const moved = lists.find((list) => list.id === id);
    if (!moved) throw new ChecklistNotFoundError(`リストがありません: ${id}`);
    const from = lists.indexOf(moved);
    const to = Math.min(Math.max(Math.floor(toIndex), 0), lists.length - 1);
    // 動かないなら、連番でない値も振り直さない（書き込みを増やさない）
    if (to === from) return;

    const reordered = lists.filter((list) => list.id !== id);
    reordered.splice(to, 0, moved);

    await Promise.all(
      reordered.flatMap((list, position) =>
        list.position === position ? [] : [db.checklists.update(list.id, { position })],
      ),
    );
  });
}

/** 検索の照合用に正規化する（データ設計書 4.3 節）: NFKC → 小文字。ひらがな化はしない */
const forMatch = (s: string) => s.normalize("NFKC").toLowerCase();

/**
 * 検索とタグ絞り込み（仕様書 5.1 節、データ設計書 4.3 節）。
 * 検索語を空白で分けた語をすべて、リスト名か項目名・サブ項目名に含むリスト（AND）。タグは完全一致ですべて持つもの（AND）。
 * 一覧と同じ並び（position の昇順。4.5 節）。語もタグも空なら全件
 */
export async function searchChecklists(query: string, tags: string[]): Promise<Checklist[]> {
  // NFKC で全角空白は半角空白になるので、\s で分けられる
  const words = forMatch(query)
    .split(/\s+/)
    .filter((w) => w !== "");
  const all = await listChecklists();
  return all.filter((checklist) => {
    if (!tags.every((tag) => checklist.tags.includes(tag))) return false;
    if (words.length === 0) return true;
    const haystack = [
      checklist.title,
      ...checklist.items.flatMap((item) => [item.title, ...item.children.map((c) => c.title)]),
    ].map(forMatch);
    return words.every((word) => haystack.some((text) => text.includes(word)));
  });
}

/**
 * 全データ削除（仕様書 5.5 節、データ設計書 4 章）。
 * リストを全削除し、localStorage の設定も消す。リストが 0 件でも成功する
 */
export async function clearAllData(): Promise<void> {
  await db.checklists.clear();
  removeSettings();
}
