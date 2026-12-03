import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { EMOJI_TITLE, makeBoundaryMaxInput, makeWithSubItems, repeat } from "@/test/fixtures";
import invalidDate from "@/test/fixtures/export-invalid-date.json?raw";
import invalidUrl from "@/test/fixtures/export-invalid-url.json?raw";
import minimal from "@/test/fixtures/export-minimal.json?raw";
import notJson from "@/test/fixtures/export-not-json.txt?raw";
import tooDeep from "@/test/fixtures/export-too-deep.json?raw";
import v1 from "@/test/fixtures/export-v1.json?raw";
import v3 from "@/test/fixtures/export-v3.json?raw";
import valid from "@/test/fixtures/export-valid.json?raw";
import wrongFormat from "@/test/fixtures/export-wrong-format.json?raw";
import {
  createChecklist,
  exportChecklist,
  importChecklist,
  serializeExportFile,
} from "./checklists";
import { describeImportIssue, MAX_IMPORT_BYTES, parseImportFile } from "./import";
import type { ExportFile, ValidationIssue } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** 正常ファイルを部分的に変えた文字列を作る */
function variant(change: (file: Record<string, unknown>) => void): string {
  const file = JSON.parse(valid) as Record<string, unknown>;
  change(file);
  return JSON.stringify(file);
}

describe("parseImportFile（データ設計書 5.3 節）", () => {
  it("正常なファイルを ExportFile として返す", () => {
    const result = parseImportFile(valid);

    expect(result).toEqual({
      ok: true,
      file: {
        format: "checklist-export",
        version: 2,
        exportedAt: "2026-12-01T03:00:00.000Z",
        checklist: {
          title: "リリース手順",
          description: "本番リリース前に必ず通す確認",
          tags: ["仕事", "リリース"],
          items: [
            {
              title: "CI が緑であることを確認",
              note: "",
              url: "https://example.com/ci",
              dueDate: null,
              children: [],
            },
            {
              title: "リリースノートを書く",
              note: "前回との差分を箇条書き",
              url: null,
              dueDate: null,
              children: [
                { title: "新機能", note: "", url: null, dueDate: null },
                {
                  title: "不具合の修正",
                  note: "Issue 番号を添える",
                  url: "https://example.com/issues",
                  dueDate: "2026-12-10",
                },
              ],
            },
          ],
        },
      },
    });
  });

  it("version 1 のファイルは、各項目に children: [] を補って version 2 として返す", () => {
    const result = parseImportFile(v1);

    expect(result).toEqual({
      ok: true,
      file: {
        format: "checklist-export",
        version: 2,
        exportedAt: "2026-10-18T03:00:00.000Z",
        checklist: {
          title: "リリース手順",
          description: "本番リリース前に必ず通す確認",
          tags: ["仕事", "リリース"],
          items: [
            {
              title: "CI が緑であることを確認",
              note: "",
              url: "https://example.com/ci",
              dueDate: null,
              children: [],
            },
            {
              title: "リリースノートを書く",
              note: "前回との差分を箇条書き",
              url: null,
              dueDate: null,
              children: [],
            },
          ],
        },
      },
    });
  });

  it("version 1 の変換は形を検査しない。項目でない要素は version 2 の規則で VALIDATION になり、既にある children は上書きしない", () => {
    const file = JSON.parse(v1) as { checklist: { items: unknown[] } };
    file.checklist.items = ["文字列", { title: "子つき", children: [{ title: "子" }] }];

    const result = parseImportFile(JSON.stringify(file));

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION",
        issues: [{ path: ["checklist", "items", 0], code: "invalid_type" }],
      },
    });

    file.checklist.items = [{ title: "子つき", children: [{ title: "子" }] }];
    const kept = parseImportFile(JSON.stringify(file));
    expect(kept.ok && kept.file.checklist.items[0]?.children.map((c) => c.title)).toEqual(["子"]);

    const notArray = JSON.parse(v1) as { checklist: Record<string, unknown> };
    notArray.checklist.items = "項目";
    expect(parseImportFile(JSON.stringify(notArray))).toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION",
        issues: [{ path: ["checklist", "items"], code: "invalid_type" }],
      },
    });
  });

  it("note / url / dueDate / description / tags が欠けていれば既定値で補う", () => {
    const result = parseImportFile(minimal);

    expect(result).toEqual({
      ok: true,
      file: expect.objectContaining({
        checklist: {
          title: "最小のリスト",
          description: "",
          tags: [],
          items: [
            {
              title: "項目だけ",
              note: "",
              url: null,
              dueDate: null,
              children: [{ title: "サブ項目だけ", note: "", url: null, dueDate: null }],
            },
          ],
        },
      }),
    });
  });

  it("version 2 の項目に children がなければ空にする", () => {
    const text = variant((f) => {
      (f.checklist as { items: Record<string, unknown>[] }).items = [{ title: "子なし" }];
    });

    const result = parseImportFile(text);

    expect(result.ok && result.file.checklist.items[0]?.children).toEqual([]);
  });

  it("サブ項目の下に children があれば VALIDATION（invalid_type）で拒否する（export-too-deep）", () => {
    expect(parseImportFile(tooDeep)).toEqual({
      ok: false,
      error: {
        code: "VALIDATION",
        issues: [
          {
            path: ["checklist", "items", 0, "children", 0, "children"],
            code: "invalid_type",
            message: "サブ項目の下にはサブ項目を置けません",
          },
        ],
      },
    });
  });

  it("サブ項目の children が空配列でも、黙って捨てずに拒否する", () => {
    const text = variant((f) => {
      (f.checklist as { items: Record<string, unknown>[] }).items = [
        { title: "荷造り", children: [{ title: "台所", children: [] }] },
      ];
    });

    expect(parseImportFile(text)).toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION",
        issues: [
          {
            path: ["checklist", "items", 0, "children", 0, "children"],
            message: "サブ項目の下にはサブ項目を置けません",
          },
        ],
      },
    });
  });

  it("項目の children が配列でなければ、汎用の文言の invalid_type にする", () => {
    const text = variant((f) => {
      (f.checklist as { items: Record<string, unknown>[] }).items = [
        { title: "荷造り", children: null },
      ];
    });

    expect(parseImportFile(text)).toEqual({
      ok: false,
      error: {
        code: "VALIDATION",
        issues: [
          {
            path: ["checklist", "items", 0, "children"],
            code: "invalid_type",
            message: "値の形式が正しくありません",
          },
        ],
      },
    });
  });

  const sub = { title: "サブ項目" };
  const many = (n: number, make: () => unknown) => Array.from({ length: n }, make);
  it.each([
    ["項目 500 件", many(500, () => ({ title: "項目" }))],
    ["項目 1 件 + サブ項目 499 件", [{ title: "項目", children: many(499, () => sub) }]],
    ["項目 250 件 + 各 1 件のサブ項目", many(250, () => ({ title: "項目", children: [sub] }))],
  ])("項目とサブ項目を合わせて 500 件なら通す（%s）", (_name, items) => {
    const text = variant((f) => ((f.checklist as Record<string, unknown>).items = items));
    expect(parseImportFile(text).ok).toBe(true);
  });

  it.each([
    ["項目 501 件", many(501, () => ({ title: "項目" }))],
    ["項目 1 件 + サブ項目 500 件", [{ title: "項目", children: many(500, () => sub) }]],
  ])("項目とサブ項目を合わせて 501 件なら too_many で拒否する（%s）", (_name, items) => {
    const text = variant((f) => ((f.checklist as Record<string, unknown>).items = items));
    expect(parseImportFile(text)).toEqual({
      ok: false,
      error: {
        code: "VALIDATION",
        issues: [
          {
            path: ["checklist", "items"],
            code: "too_many",
            message: "項目は 500 件までです（サブ項目を含む）",
          },
        ],
      },
    });
  });

  it("items が欠けていれば空にし、未知のキーは無視する", () => {
    const text = variant((f) => {
      f.extra = "将来のキー";
      (f.checklist as Record<string, unknown>).items = undefined;
      (f.checklist as Record<string, unknown>).color = "red";
    });

    const result = parseImportFile(text);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.file.checklist.items).toEqual([]);
    expect("extra" in result.file).toBe(false);
    expect("color" in result.file.checklist).toBe(false);
  });

  it("JSON として読めなければ INVALID_JSON", () => {
    expect(parseImportFile(notJson)).toEqual({ ok: false, error: { code: "INVALID_JSON" } });
    expect(parseImportFile("")).toEqual({ ok: false, error: { code: "INVALID_JSON" } });
  });

  it.each([
    ["format が違う", wrongFormat],
    ["null", "null"],
    ["配列", "[]"],
    ["文字列", '"checklist-export"'],
    ["数値", "1"],
    ["format がない", variant((f) => delete f.format)],
  ])("オブジェクトでないか format が違えば NOT_EXPORT_FILE（%s）", (_name, text) => {
    expect(parseImportFile(text)).toEqual({ ok: false, error: { code: "NOT_EXPORT_FILE" } });
  });

  it.each([
    ["3", v3, 3],
    ['"2"（文字列）', variant((f) => (f.version = "2")), "2"],
    ['"1"（文字列）', variant((f) => (f.version = "1")), "1"],
    ["1.5", variant((f) => (f.version = 1.5)), 1.5],
    ["0", variant((f) => (f.version = 0)), 0],
    ["なし", variant((f) => delete f.version), undefined],
  ])("version が整数の 1 でも 2 でもなければ UNSUPPORTED_VERSION（%s）", (_name, text, version) => {
    expect(parseImportFile(text)).toEqual({
      ok: false,
      error: { code: "UNSUPPORTED_VERSION", version },
    });
  });

  it("URL が http(s) でなければ VALIDATION で、path は checklist から始まる", () => {
    expect(parseImportFile(invalidUrl)).toEqual({
      ok: false,
      error: {
        code: "VALIDATION",
        issues: [
          {
            path: ["checklist", "items", 0, "url"],
            code: "invalid_url",
            message: "http または https の URL を入力してください",
          },
        ],
      },
    });
  });

  it("存在しない日付は VALIDATION", () => {
    expect(parseImportFile(invalidDate)).toEqual({
      ok: false,
      error: {
        code: "VALIDATION",
        issues: [
          {
            path: ["checklist", "items", 0, "dueDate"],
            code: "invalid_date",
            message: "存在する日付を入力してください",
          },
        ],
      },
    });
  });

  it("title / exportedAt / checklist の欠落や型違いは VALIDATION", () => {
    const noTitle = parseImportFile(
      variant((f) => delete (f.checklist as Record<string, unknown>).title),
    );
    expect(noTitle).toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION",
        issues: [{ path: ["checklist", "title"], code: "invalid_type" }],
      },
    });

    const badDate = parseImportFile(variant((f) => (f.exportedAt = "2026-10-18")));
    expect(badDate).toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION",
        issues: [
          {
            path: ["exportedAt"],
            code: "invalid_type",
            message: "ファイルの形式が正しくありません",
          },
        ],
      },
    });

    const noChecklist = parseImportFile(variant((f) => delete f.checklist));
    expect(noChecklist).toMatchObject({
      ok: false,
      error: { code: "VALIDATION", issues: [{ path: ["checklist"], code: "invalid_type" }] },
    });
  });

  it("上限いっぱい（boundary-max）は通り、1 つ超えると VALIDATION で違反箇所を示す", async () => {
    const max = makeBoundaryMaxInput();
    const file: ExportFile = {
      format: "checklist-export",
      version: 2,
      exportedAt: "2026-10-18T03:00:00.000Z",
      checklist: max,
    };
    expect(parseImportFile(serializeExportFile(file)).ok).toBe(true);

    const over = structuredClone(file);
    over.checklist.title = repeat("あ", 101);
    over.checklist.items[0] = {
      ...over.checklist.items[0],
      note: repeat("あ", 2001),
    } as ExportFile["checklist"]["items"][number];
    const result = parseImportFile(serializeExportFile(over));
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: "VALIDATION",
        issues: [
          {
            path: ["checklist", "title"],
            code: "too_long",
            message: "タイトルは 100 文字以内です",
          },
          {
            path: ["checklist", "items", 0, "note"],
            code: "too_long",
            message: "補足メモは 2000 文字以内です",
          },
        ],
      },
    });
  });

  it("文字数はコードポイントで数える（絵文字を含むタイトル）", () => {
    // EMOJI_TITLE は UTF-16 で 12、コードポイントで 8。12 回で 96 コードポイント（UTF-16 では 144）だが通る
    const text = variant(
      (f) => ((f.checklist as Record<string, unknown>).title = repeat(EMOJI_TITLE, 12)),
    );
    expect(parseImportFile(text).ok).toBe(true);
  });

  it("読み込めるファイルの上限は 20,000,000 バイト", () => {
    expect(MAX_IMPORT_BYTES).toBe(20_000_000);
  });
});

describe("describeImportIssue（データ設計書 5.3.1 節「画面への表示」）", () => {
  const issue = (path: (string | number)[], message = "文言"): ValidationIssue => ({
    path,
    code: "invalid_type",
    message,
  });

  it.each([
    [["checklist", "title"], "タイトル: 文言"],
    [["checklist", "items", 2, "url"], "項目 3 の URL: 文言"],
    [["checklist", "items", 0, "dueDate"], "項目 1 の期限: 文言"],
    [["checklist", "items", 1, "children", 0, "url"], "項目 2 のサブ項目 1 の URL: 文言"],
    [["checklist", "items", 0, "children", 1, "dueDate"], "項目 1 のサブ項目 2 の期限: 文言"],
    [["checklist", "items", 0, "children", 1, "title"], "項目 1 のサブ項目 2 の項目名: 文言"],
    [["checklist", "items", 0, "children", 1, "children"], "項目 1 のサブ項目 2: 文言"],
    [["checklist", "items", 0, "children", 1], "項目 1 のサブ項目 2: 文言"],
    [["checklist", "items", 0, "children"], "項目 1 のサブ項目の一覧: 文言"],
    [["checklist", "items", 0], "項目 1: 文言"],
    [["checklist", "items"], "項目: 文言"],
    [["exportedAt"], "ファイル形式: 文言"],
  ])("%j → %s", (path, expected) => {
    expect(describeImportIssue(issue(path))).toBe(expected);
  });
});

describe("importChecklist（仕様書 4.3 節）", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-25T01:02:03.004Z"));
  });

  afterEach(async () => {
    vi.useRealTimers();
    await db.checklists.clear();
  });

  const parsed = (): ExportFile => {
    const result = parseImportFile(valid);
    if (!result.ok) throw new Error("fixture が不正");
    return result.file;
  };

  it("新しい id を採番し、未完了・現在時刻で保存して返す", async () => {
    const checklist = await importChecklist(parsed());

    expect(checklist.id).toMatch(UUID);
    expect(checklist.createdAt).toBe("2026-10-25T01:02:03.004Z");
    expect(checklist.updatedAt).toBe("2026-10-25T01:02:03.004Z");
    expect(checklist.title).toBe("リリース手順");
    expect(checklist.tags).toEqual(["仕事", "リリース"]);
    expect(checklist.items.map((i) => [i.title, i.checked, i.checkedAt])).toEqual([
      ["CI が緑であることを確認", false, null],
      ["リリースノートを書く", false, null],
    ]);
    for (const item of checklist.items) expect(item.id).toMatch(UUID);
    expect(await db.checklists.get(checklist.id)).toEqual(checklist);
  });

  it("同名のリストがあっても上書きせず、常に新規に追加する", async () => {
    const first = await importChecklist(parsed());
    const second = await importChecklist(parsed());

    expect(second.id).not.toBe(first.id);
    expect(second.title).toBe(first.title);
    expect(await db.checklists.count()).toBe(2);
  });

  it("正規化を通す（前後の空白と重複タグ）", async () => {
    const file = parsed();
    file.checklist.title = "  空白つき  ";
    file.checklist.tags = ["a", " a ", "b"];

    const checklist = await importChecklist(file);

    expect(checklist.title).toBe("空白つき");
    expect(checklist.tags).toEqual(["a", "b"]);
  });

  it("サブ項目を持つファイルは、親子関係と順序を保ち、すべて未完了の新しい id で取り込む", async () => {
    const checklist = await importChecklist(parsed());

    expect(checklist.items.map((i) => [i.title, i.children.map((c) => c.title)])).toEqual([
      ["CI が緑であることを確認", []],
      ["リリースノートを書く", ["新機能", "不具合の修正"]],
    ]);
    expect(checklist.items[1]?.children[1]).toEqual({
      id: expect.stringMatching(UUID),
      title: "不具合の修正",
      note: "Issue 番号を添える",
      url: "https://example.com/issues",
      dueDate: "2026-12-10",
      checked: false,
      checkedAt: null,
    });
  });

  it("サブ項目を持つリストを書き出して読み込むと、親子関係と順序が保たれ、すべて未完了になる", async () => {
    await db.checklists.put(makeWithSubItems());
    const text = serializeExportFile(await exportChecklist("with-sub-items"));

    const result = parseImportFile(text);
    if (!result.ok) throw new Error("読み戻せない");
    const imported = await importChecklist(result.file);

    expect(imported.items.map((i) => [i.title, i.children.map((c) => c.title)])).toEqual([
      ["転居届", []],
      ["荷造り", ["台所", "寝室", "書斎"]],
      ["鍵の返却", []],
    ]);
    const all = imported.items.flatMap((i) => [i, ...i.children]);
    expect(all.every((i) => !i.checked && i.checkedAt === null)).toBe(true);
  });

  it("書き出したファイルを読み込むと、チェック状態を除いて同じ内容の別のリストになる", async () => {
    const source = await createChecklist(makeBoundaryMaxInput());
    await db.checklists.update(source.id, {
      items: source.items.map((i) => ({
        ...i,
        checked: true,
        checkedAt: "2026-10-25T00:00:00.000Z",
      })),
    });
    const text = serializeExportFile(await exportChecklist(source.id));

    const result = parseImportFile(text);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const imported = await importChecklist(result.file);

    expect(imported.id).not.toBe(source.id);
    expect(imported.items).toHaveLength(500);
    expect(imported.items.every((i) => !i.checked && i.checkedAt === null)).toBe(true);
    expect(imported.items.map((i) => i.title)).toEqual(source.items.map((i) => i.title));
  });
});
