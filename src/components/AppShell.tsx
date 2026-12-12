import { useEffect } from "react";
import { Inspector } from "@/components/Inspector";
import { MoreFlyout } from "@/components/MoreSheet";
import { PlanCanvas } from "@/components/PlanCanvas";
import { Toolbar } from "@/components/Toolbar";
import { TopBar } from "@/components/TopBar";
import { View3D } from "@/components/View3D";
import { toolAfterSpace } from "@/lib/keys";
import { useEditor } from "@/state/editor-context";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function AppShell() {
  const editor = useEditor();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      if (event.key === " " || event.code === "Space") {
        if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || editor.confirm) return;
        event.preventDefault();
        editor.setTool(toolAfterSpace(editor.tool));
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) editor.redo();
        else editor.undo();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
        event.preventDefault();
        editor.redo();
      } else if (event.key === "Delete" || event.key === "Backspace") {
        editor.deleteSelection();
      } else if (event.key === "Escape") {
        editor.select(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editor]);

  return (
    <div className="app-shell h-full min-h-0 bg-background">
      <div className="shell-top">
        <TopBar />
      </div>
      <main className="shell-stage relative min-h-0 flex-1">
        {editor.mode === "2d" ? <PlanCanvas /> : <View3D />}
        <MoreFlyout />
        {editor.toast ? (
          <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex justify-center md:top-4">
            <div className="rounded-full bg-[#241f1b] px-4 py-2 text-sm font-medium text-white shadow-lg">{editor.toast}</div>
          </div>
        ) : null}
      </main>
      <aside className="shell-side max-h-[42vh] overflow-y-auto border-t border-border bg-card empty:hidden md:max-h-none md:border-t-0 md:border-l">
        <Inspector />
      </aside>
      <div className="shell-tools min-h-0">
        <Toolbar />
      </div>
      <PhoneDock />
      <Dialog open={Boolean(editor.confirm)} onOpenChange={(open) => { if (!open) editor.closeConfirm(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editor.confirm?.title}</DialogTitle>
            <DialogDescription>{editor.confirm?.body}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-row justify-end gap-2">
            <Button type="button" variant="outline" onClick={editor.closeConfirm}>取消</Button>
            <Button
              type="button"
              variant={editor.confirm?.destructive ? "destructive" : "default"}
              onClick={() => {
                const action = editor.confirm?.action;
                editor.closeConfirm();
                action?.();
              }}
            >
              {editor.confirm?.confirmLabel ?? "确定"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PhoneDock() {
  const editor = useEditor();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-3 pt-2 pb-[max(0.45rem,env(safe-area-inset-bottom))] md:hidden">
      <div className="pointer-events-auto flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-11 rounded-xl bg-white px-3 font-bold"
          onClick={() => {
            if (editor.mode === "3d") editor.viewApi.current?.reset();
            else editor.requestFit();
          }}
        >
          适应
        </Button>
        <Button
          type="button"
          variant={editor.viewLocked ? "default" : "outline"}
          aria-pressed={editor.viewLocked}
          className="h-11 rounded-xl bg-white px-3 font-bold data-[variant=default]:bg-primary"
          onClick={() => editor.setViewLocked(!editor.viewLocked)}
        >
          锁定
        </Button>
        <Button
          type="button"
          className="look-3d h-11 rounded-xl px-3 font-bold"
          onClick={() => editor.setMode(editor.mode === "2d" ? "3d" : "2d")}
        >
          {editor.mode === "2d" ? "看3D" : "看平面"}
        </Button>
      </div>
    </div>
  );
}
