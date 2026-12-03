/**
 * 読み込みファイルの解析（仕様書 4.3 節、データ設計書 5.3 節）。DB は触らない。
 * 保存は checklists.ts の importChecklist が行う。
 */
import { exportFileV2Schema, fieldName, toValidationIssues } from "./schema";
import type { ExportFile, ImportError, Result, ValidationIssue } from "./types";

/**
 * 読み込めるファイルの上限（バイト）。各フィールドが上限いっぱいのリストを本アプリが書き出した
 * 理論最大（約 13 MB）に余裕を持たせた値。仕様書 4.3 節・画面設計書 3.4 節と同じ値にする。
 * 画面側が File.size で判定し、超えていれば読まずに NOT_EXPORT_FILE として扱う
 */
export const MAX_IMPORT_BYTES = 20_000_000;

/**
 * version 1（M5 まで。サブ項目なし）を 2 にする（データ設計書 5.3 節の手順 4）。version を書き換えるだけで、形の検査はしない。
 * children のない項目には、version 2 のスキーマの既定値で [] が入る。既にある children は上書きせず、version 2 の規則で検証する
 */
const upgradeV1 = (record: Record<string, unknown>) => ({ ...record, version: 2 });

/** データ設計書 5.3 節の順序で判定する */
export function parseImportFile(text: string): Result<ExportFile, ImportError> {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: { code: "INVALID_JSON" } };
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, error: { code: "NOT_EXPORT_FILE" } };
  }
  const record = value as Record<string, unknown>;
  if (record.format !== "checklist-export") {
    return { ok: false, error: { code: "NOT_EXPORT_FILE" } };
  }
  const version = record.version;
  if (version !== 1 && version !== 2) {
    return { ok: false, error: { code: "UNSUPPORTED_VERSION", version } };
  }
  const parsed = exportFileV2Schema.safeParse(version === 1 ? upgradeV1(record) : record);
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", issues: toValidationIssues(parsed.error) } };
  }
  return { ok: true, file: parsed.data };
}

/**
 * 違反箇所の表示（データ設計書 5.3.1 節「画面への表示」）。
 * path に items のインデックス i があれば「項目 i+1 の <欄>: <文言>」、さらに children のインデックス j があれば
 * 「項目 i+1 のサブ項目 j+1 の <欄>: <文言>」、どちらもなければ「<欄>: <文言>」。
 * 項目やサブ項目そのものの違反（欄がない、またはサブ項目の下の children）は欄を付けない（「項目 1 のサブ項目 2: …」）
 */
export function describeImportIssue(issue: ValidationIssue): string {
  const { path } = issue;
  const itemsAt = path.indexOf("items");
  const i = itemsAt >= 0 ? path[itemsAt + 1] : undefined;
  if (typeof i !== "number") return `${fieldName(path) ?? "ファイル形式"}: ${issue.message}`;

  const childrenAt = path.indexOf("children", itemsAt + 2);
  const j = childrenAt === itemsAt + 2 ? path[childrenAt + 1] : undefined;
  const where = typeof j === "number" ? `項目 ${i + 1} のサブ項目 ${j + 1}` : `項目 ${i + 1}`;
  // 位置（項目 i、サブ項目 j）より後ろにある欄の名前。サブ項目の下の children は位置だけで示す
  const rest = path.slice(typeof j === "number" ? childrenAt + 2 : itemsAt + 2);
  const field =
    rest.length === 0 || (rest[0] === "children" && typeof j === "number")
      ? undefined
      : fieldName(path);
  if (field === undefined) return `${where}: ${issue.message}`;
  // 「の」の後の空白は、欄名が英字で始まるとき（URL）だけ置く。和文どうしは詰める（「項目 1 の期限」）
  const joined = /^[A-Za-z]/.test(field) ? `の ${field}` : `の${field}`;
  return `${where} ${joined}: ${issue.message}`;
}
