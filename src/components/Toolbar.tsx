import { Columns2, DoorOpen, Ellipsis, MousePointer2, PenLine, RectangleHorizontal, Redo2, Ruler, Sofa, SquareDashedMousePointer, Trash2, TrendingUp, Undo2 } from "lucide-react";
import { formatMeters } from "@/lib/geometry";
import { floorOf } from "@/lib/project";
import { LIMITS, type Tool } from "@/lib/types";
import { useEditor } from "@/state/editor-context";
import { Button } from "@/components/ui/button";
import { cancelMoreClose, scheduleMoreClose, useFinePointer } from "@/components/MoreSheet";

const tools: { id: Tool; label: string; icon: typeof PenLine }[] = [
  { id: "wall", label: "画墙", icon: PenLine },
  { id: "door", label: "门", icon: DoorOpen },
  { id: "window", label: "窗", icon: RectangleHorizontal },
  { id: "stair", label: "楼梯", icon: TrendingUp },
  { id: "wardrobe", label: "衣柜", icon: Columns2 },
  { id: "sofa", label: "沙发", icon: Sofa },
  { id: "select", label: "移动", icon: MousePointer2 },
  { id: "multi", label: "多选", icon: SquareDashedMousePointer },
  { id: "dimension", label: "添加尺寸", icon: Ruler },
];

export function Toolbar() {
  const editor = useEditor();
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto border-r border-border bg-[#fbf7f1] p-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] md:p-2">
      <div className="grid grid-cols-1 gap-1.5">
        {editor.mode === "2d" ? <DrawTools /> : <ViewTools />}
      </div>
      <div className="mt-auto grid gap-1.5 pt-1">
        <StoryHeight />
        <Button type="button" className="look-3d tool-btn w-full" onClick={() => editor.setMode(editor.mode === "2d" ? "3d" : "2d")}>
          {editor.mode === "2d" ? "看3D" : "看平面"}
        </Button>
        <MoreButton />
      </div>
    </div>
  );
}

function DrawTools() {
  const editor = useEditor();
  return (
    <>
      {tools.map((tool) => (
        <Button
          key={tool.id}
          type="button"
          variant={editor.tool === tool.id ? "default" : "outline"}
          className="tool-btn bg-white data-[variant=default]:bg-primary"
          onClick={() => editor.setTool(tool.id === "multi" && editor.tool === "multi" ? "select" : tool.id)}
        >
          <tool.icon />
          {tool.label}
        </Button>
      ))}
      <Button type="button" variant="outline" className="tool-btn bg-white" disabled={!editor.canUndo} onClick={editor.undo}>
        <Undo2 />撤销
      </Button>
      <Button type="button" variant="outline" className="tool-btn bg-white" disabled={!editor.canRedo} onClick={editor.redo}>
        <Redo2 />重做
      </Button>
      <Button type="button" variant="outline" className="tool-btn bg-white" onClick={editor.deleteSelection}>
        <Trash2 />删除
      </Button>
    </>
  );
}

function ViewTools() {
  const editor = useEditor();
  const api = () => editor.viewApi.current;
  return (
    <>
      <Button type="button" variant={editor.viewFloors === "all" ? "default" : "outline"} className="tool-btn data-[variant=outline]:bg-white" onClick={() => editor.setViewFloors("all")}>全楼</Button>
      <Button type="button" variant={editor.viewFloors === "current" ? "default" : "outline"} className="tool-btn data-[variant=outline]:bg-white" onClick={() => editor.setViewFloors("current")}>本层</Button>
      <Button type="button" variant="outline" className="tool-btn bg-white" onClick={() => api()?.yaw(0.45)}>左转</Button>
      <Button type="button" variant="outline" className="tool-btn bg-white" onClick={() => api()?.yaw(-0.45)}>右转</Button>
      <Button type="button" variant="outline" className="tool-btn bg-white" onClick={() => api()?.top()}>俯视</Button>
      <Button type="button" variant="outline" className="tool-btn bg-white" onClick={() => api()?.south()}>从南看</Button>
      <Button type="button" variant="outline" className="tool-btn bg-white" onClick={() => api()?.reset()}>复位</Button>
    </>
  );
}

function StoryHeight() {
  const editor = useEditor();
  const floor = floorOf(editor.project);
  return (
    <div className="rounded-xl border border-border bg-white px-1 py-1.5 text-center">
      <div className="text-[11px] leading-none font-bold">层高</div>
      <div className="mt-1 text-sm leading-none font-bold tabular-nums">{formatMeters(floor.storyHeight)}</div>
      <div className="mt-1 flex justify-center gap-1">
        <Button type="button" variant="outline" className="step-btn" aria-label="降低层高" onClick={() => editor.nudgeStory(-LIMITS.storyStep)}>－</Button>
        <Button type="button" variant="outline" className="step-btn" aria-label="升高层高" onClick={() => editor.nudgeStory(LIMITS.storyStep)}>＋</Button>
      </div>
    </div>
  );
}

function MoreButton() {
  const editor = useEditor();
  const fine = useFinePointer();
  return (
    <Button
      type="button"
      variant={editor.moreOpen ? "default" : "outline"}
      className="tool-btn bg-white data-[variant=default]:bg-primary"
      onClick={() => editor.setMoreOpen(!editor.moreOpen)}
      onPointerEnter={() => cancelMoreClose()}
      onPointerLeave={() => scheduleMoreClose(() => editor.setMoreOpen(false), fine)}
    >
      <Ellipsis />
      更多
    </Button>
  );
}
