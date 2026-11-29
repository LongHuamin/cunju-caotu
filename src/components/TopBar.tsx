import { useEditor } from "@/state/editor-context";
import { Button } from "@/components/ui/button";

export function TopBar() {
  const editor = useEditor();
  return (
    <header className="border-b border-border bg-[#fbf7f1] px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
      <div className="flex items-center gap-2">
        <div className="min-w-0">
          <h1 className="text-[17px] leading-tight font-bold">村居草图</h1>
          <p className="text-[11px] text-muted-foreground">自动留在这台手机</p>
        </div>
        <div className="ml-auto grid h-11 w-40 grid-cols-2 rounded-xl bg-[#efe8dc] p-1">
          <Button
            type="button"
            variant={editor.project.activeFloor === 1 ? "secondary" : "ghost"}
            className="h-full rounded-lg text-base font-bold"
            onClick={() => editor.setFloor(1)}
          >
            一层
          </Button>
          <Button
            type="button"
            variant={editor.project.activeFloor === 2 ? "secondary" : "ghost"}
            className="h-full rounded-lg text-base font-bold"
            onClick={() => editor.setFloor(2)}
          >
            二层
          </Button>
        </div>
      </div>
    </header>
  );
}
