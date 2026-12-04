import { Ellipsis } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useMediaQuery } from "@/lib/useMediaQuery";

export type ActionMenuItem = {
  label: string;
  icon: ReactNode;
  /** 取り消せない操作（削除など）は赤で出す */
  danger?: boolean;
  /**
   * 選ぶとフォーカスを別の場所へ移す項目（確認ダイアログを開く、編集画面で行の段を変えるなど）。
   * 閉じるときにトリガーへフォーカスを戻さず、移した先に任せる
   */
  movesFocus?: boolean;
  onSelect: () => void;
};

type Props = {
  /** トリガーの aria-label とボトムシートの見出し */
  label?: string;
  items: ActionMenuItem[];
};

/**
 * 「…」メニュー（画面設計書 4 章の ActionMenu）。
 * 幅 640px 以上ではドロップダウン、未満ではボトムシートで項目を出す（3.2 節）。
 */
export function ActionMenu({ label = "操作メニュー", items }: Props) {
  const wide = useMediaQuery("(min-width: 640px)");
  const [open, setOpen] = useState(false);
  // フォーカスを移す項目（確認ダイアログを開くなど）を選んで閉じたときだけ、トリガーへフォーカスを戻さない（移した先が受け取る）。
  // それ以外（書き出しなど）やキャンセルでは、キーボード操作を続けられるようトリガーへ戻す。
  // 中身は閉じた後に実行する操作（ドロップダウンは開いている間フォーカスを中に閉じ込めるので、閉じる前に移しても戻される）
  const handoff = useRef<(() => void) | null>(null);
  const onCloseAutoFocus = (event: Event) => {
    const run = handoff.current;
    handoff.current = null;
    if (!run) return;
    event.preventDefault();
    run();
  };
  const trigger = (
    <Button variant="ghost" size="icon" aria-label={label}>
      <Ellipsis aria-hidden="true" />
    </Button>
  );

  if (wide) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
        <DropdownMenuContent align="end" onCloseAutoFocus={onCloseAutoFocus}>
          {items.map((item) => (
            <DropdownMenuItem
              key={item.label}
              // shadcn の既定は約 27px。タップ領域 44px（画面設計書 2.1 節）に合わせる
              className="min-h-11"
              variant={item.danger ? "destructive" : "default"}
              onSelect={() => {
                if (item.movesFocus) handoff.current = item.onSelect;
                else item.onSelect();
              }}
            >
              {item.icon}
              {item.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    // repositionInputs を切ると、vaul の iOS 向けのスクロール処理（usePreventScroll）も止まる。
    // それは iOS のときだけ、シートを押している間にスクロールの固定を外して元の位置へ戻し、離すと先頭へ戻す。
    // ホーム画面アプリ（standalone）では body を固定しないのでページが実際に動き、指のわずかな移動が
    // 下へのスワイプと判定されてシートが閉じ、項目が実行されなかった（e2e/ios.spec.ts）。
    // シートに入力欄はないので入力欄の位置合わせは要らず、スクロールの固定は Radix の Dialog が行う
    <Drawer open={open} onOpenChange={setOpen} repositionInputs={false}>
      <DrawerTrigger asChild>{trigger}</DrawerTrigger>
      <DrawerContent onCloseAutoFocus={onCloseAutoFocus}>
        <DrawerTitle className="sr-only">{label}</DrawerTitle>
        <DrawerDescription className="sr-only">操作を選んでください</DrawerDescription>
        <div className="flex flex-col gap-1 p-4">
          {items.map((item, index) => (
            <Button
              key={item.label}
              variant="ghost"
              className={item.danger ? "justify-start text-destructive" : "justify-start"}
              // 開いたら最初の項目にフォーカスする（画面設計書 5.1 節）
              autoFocus={index === 0}
              onClick={() => {
                // ボトムシートは閉じるとすぐにフォーカスの閉じ込めを解くので、操作はその場で実行し、トリガーへ戻さないだけにする
                handoff.current = item.movesFocus ? () => undefined : null;
                setOpen(false);
                item.onSelect();
              }}
            >
              {item.icon}
              {item.label}
            </Button>
          ))}
          <DrawerClose asChild>
            <Button variant="outline" className="mt-2">
              キャンセル
            </Button>
          </DrawerClose>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
