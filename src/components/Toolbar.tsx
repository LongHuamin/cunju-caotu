import { DoorOpen, Ellipsis, MousePointer2, PenLine, RectangleHorizontal, Redo2, SquareDashedMousePointer, Trash2, Undo2 } from "lucide-react";
import type { Tool } from "@/lib/types";
import { useEditor } from "@/state/editor-context";
import { Button } from "@/components/ui/button";

const tools: { id: Tool; label: string; icon: typeof PenLine }[] = [
  { id: "wall", label: "画墙", icon: PenLine },
  { id: "door", label: "门", icon: DoorOpen },
  { id: "window", label: "窗", icon: RectangleHorizontal },
  { id: "select", label: "选择", icon: MousePointer2 },
  { id: "multi", label: "多选", icon: SquareDashedMousePointer },
];

export function Toolbar() {
  const editor = useEditor();
  if (editor.mode === "3d") return <ViewToolbar />;
  return (
    <div className="grid grid-cols-4 gap-2 border-t border-border bg-[#fbf7f1] p-2 pb-[max(0.55rem,env(safe-area-inset-bottom))] md:flex md:h-full md:flex-col md:border-t-0 md:border-r md:pb-3">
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
      <Button type="button" variant="outline" className="tool-btn bg-white" onClick={() => editor.setMoreOpen(true)}>
        <Ellipsis />更多
      </Button>
    </div>
  );
}

function ViewToolbar() {
  const editor = useEditor();
  const api = () => editor.viewApi.current;
  return (
    <div className="grid grid-cols-4 gap-2 border-t border-border bg-[#fbf7f1] p-2 pb-[max(0.55rem,env(safe-area-inset-bottom))] md:flex md:h-full md:flex-col md:border-t-0 md:border-r">
      <Button type="button" variant={editor.viewFloors === "all" ? "default" : "outline"} className="tool-btn data-[variant=outline]:bg-white" onClick={() => editor.setViewFloors("all")}>全楼</Button>
      <Button type="button" variant={editor.viewFloors === "current" ? "default" : "outline"} className="tool-btn data-[variant=outline]:bg-white" onClick={() => editor.setViewFloors("current")}>本层</Button>
      <Button type="button" variant="outline" className="tool-btn bg-white" onClick={() => api()?.yaw(0.45)}>左转</Button>
      <Button type="button" variant="outline" className="tool-btn bg-white" onClick={() => api()?.yaw(-0.45)}>右转</Button>
      <Button type="button" variant="outline" className="tool-btn bg-white" onClick={() => api()?.top()}>俯视</Button>
      <Button type="button" variant="outline" className="tool-btn bg-white" onClick={() => api()?.south()}>从南看</Button>
      <Button type="button" variant="outline" className="tool-btn bg-white" onClick={() => api()?.reset()}>复位</Button>
      <Button type="button" variant="outline" className="tool-btn bg-white" onClick={() => editor.setMoreOpen(true)}>更多</Button>
    </div>
  );
}
