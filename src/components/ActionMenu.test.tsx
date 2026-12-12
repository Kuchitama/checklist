/**
 * ActionMenu のボトムシート（幅 640px 未満。画面設計書 3.2 節、4 章）の押し方。
 * 指で押したときはブラウザのタップの判定（click）に頼らず、押したボタンの中で離したら実行する（e2e/ios.spec.ts）
 */
import { act, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithRouter as render } from "@/test/render";
import { ActionMenu } from "./ActionMenu";

const setup = () => {
  const onSelect = vi.fn();
  render(
    <ActionMenu
      label="項目 1 の操作"
      items={[{ label: "1 段上げる", icon: null, movesFocus: true, onSelect }]}
    />,
  );
  return { onSelect, user: userEvent.setup() };
};

/** ボタンの位置を (0, 0)〜(300, 44) に置く（jsdom は配置を計算しない） */
const placeAt = (element: HTMLElement) => {
  element.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 300, bottom: 44, width: 300, height: 44, x: 0, y: 0 }) as DOMRect;
};

describe("ActionMenu のボトムシートの押し方", () => {
  it("指で押してボタンの中で離すと実行し、後から click が届いても 2 回目は実行しない", async () => {
    const { onSelect, user } = setup();
    await user.click(screen.getByRole("button", { name: "項目 1 の操作" }));
    const button = await screen.findByRole("button", { name: "1 段上げる" });
    placeAt(button);

    fireEvent.pointerDown(button, { pointerType: "touch", pointerId: 7, clientX: 10, clientY: 20 });
    // 実機では閉じるアニメーションの間ボタンが残り、そこへ click が届く。jsdom はすぐ外すので、閉じる前に続けて送る
    act(() => {
      fireEvent.pointerUp(button, { pointerType: "touch", pointerId: 7, clientX: 30, clientY: 20 });
      fireEvent.click(button);
    });
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("指をボタンの外で離すと実行しない。押しかけて取り消された（pointercancel）後の pointerup でも実行しない", async () => {
    const { onSelect, user } = setup();
    await user.click(screen.getByRole("button", { name: "項目 1 の操作" }));
    const button = await screen.findByRole("button", { name: "1 段上げる" });
    placeAt(button);

    fireEvent.pointerDown(button, { pointerType: "touch", pointerId: 1, clientX: 10, clientY: 20 });
    fireEvent.pointerUp(button, { pointerType: "touch", pointerId: 1, clientX: 10, clientY: 90 });
    fireEvent.pointerDown(button, { pointerType: "touch", pointerId: 2, clientX: 10, clientY: 20 });
    fireEvent.pointerCancel(button, { pointerType: "touch", pointerId: 2 });
    fireEvent.pointerUp(button, { pointerType: "touch", pointerId: 2, clientX: 10, clientY: 20 });
    expect(onSelect).not.toHaveBeenCalled();

    // 対照: 同じボタンを中で離せば実行される
    fireEvent.pointerDown(button, { pointerType: "touch", pointerId: 3, clientX: 10, clientY: 20 });
    fireEvent.pointerUp(button, { pointerType: "touch", pointerId: 3, clientX: 10, clientY: 20 });
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("マウスは pointerup では実行せず、click で 1 回だけ実行する", async () => {
    const { onSelect, user } = setup();
    await user.click(screen.getByRole("button", { name: "項目 1 の操作" }));
    const button = await screen.findByRole("button", { name: "1 段上げる" });
    placeAt(button);

    fireEvent.pointerDown(button, { pointerType: "mouse", pointerId: 1, clientX: 10, clientY: 20 });
    fireEvent.pointerUp(button, { pointerType: "mouse", pointerId: 1, clientX: 10, clientY: 20 });
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("キーボード（Enter）で実行できる。開き直せば、もう一度選べる", async () => {
    const { onSelect, user } = setup();
    await user.click(screen.getByRole("button", { name: "項目 1 の操作" }));
    // 開いたら最初の項目にフォーカスがある
    expect(await screen.findByRole("button", { name: "1 段上げる" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onSelect).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "項目 1 の操作" }));
    expect(await screen.findByRole("button", { name: "1 段上げる" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it("キャンセルは何も実行せずに閉じる（指で押しても）", async () => {
    const { onSelect, user } = setup();
    await user.click(screen.getByRole("button", { name: "項目 1 の操作" }));
    const cancel = await screen.findByRole("button", { name: "キャンセル" });
    placeAt(cancel);
    fireEvent.pointerDown(cancel, { pointerType: "touch", pointerId: 1, clientX: 10, clientY: 20 });
    fireEvent.pointerUp(cancel, { pointerType: "touch", pointerId: 1, clientX: 10, clientY: 20 });

    await vi.waitFor(() => expect(screen.queryByRole("button", { name: "1 段上げる" })).toBeNull());
    expect(onSelect).not.toHaveBeenCalled();
  });
});
