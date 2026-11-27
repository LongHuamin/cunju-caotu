import { formatMeters } from "@/lib/geometry";
import { floorOf } from "@/lib/project";
import { LIMITS } from "@/lib/types";
import { useEditor } from "@/state/editor-context";
import { Button } from "@/components/ui/button";
import { Stepper } from "@/components/Stepper";

export function TopBar() {
  const editor = useEditor();
  const floor = floorOf(editor.project);
  return (
    <header className="border-b border-border bg-[#fbf7f1] px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
      <div className="flex items-center gap-2">
        <div className="min-w-0">
          <h1 className="text-[17px] leading-tight font-bold">村居草图</h1>
          <p className="text-[11px] text-muted-foreground">自动留在这台手机</p>
        </div>
        <Button type="button" className="look-3d ml-auto" onClick={() => editor.setMode(editor.mode === "2d" ? "3d" : "2d")}>
          {editor.mode === "2d" ? "看3D" : "看平面"}
        </Button>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <div className="grid h-11 flex-1 grid-cols-2 rounded-xl bg-[#efe8dc] p-1">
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
        <Stepper
          label="层高"
          value={formatMeters(floor.storyHeight)}
          onDec={() => editor.nudgeStory(-LIMITS.storyStep)}
          onInc={() => editor.nudgeStory(LIMITS.storyStep)}
          decLabel="降低层高"
          incLabel="升高层高"
        />
      </div>
    </header>
  );
}
