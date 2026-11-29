import { useEffect, useRef, useState } from "react";
import { Armchair, BedDouble, Circle, Columns2, DoorOpen, Ellipsis, Fence, MousePointer2, PenLine, RectangleHorizontal, Redo2, Ruler, Sofa, Square, SquareDashedMousePointer, Trash2, TrendingUp, Undo2 } from "lucide-react";
import { formatMeters } from "@/lib/geometry";
import { floorOf } from "@/lib/project";
import { LIMITS, type Tool } from "@/lib/types";
import { useEditor } from "@/state/editor-context";
import { Button } from "@/components/ui/button";
import { cancelMoreClose, scheduleMoreClose, useFinePointer } from "@/components/MoreSheet";

const toolsBefore: { id: Tool; label: string; icon: typeof PenLine }[] = [
  { id: "wall", label: "画墙", icon: PenLine },
  { id: "door", label: "门", icon: DoorOpen },
  { id: "window", label: "窗", icon: RectangleHorizontal },
  { id: "stair", label: "楼梯", icon: TrendingUp },
];

const toolsAfter: { id: Tool; label: string; icon: typeof PenLine }[] = [
  { id: "select", label: "移动", icon: MousePointer2 },
  { id: "multi", label: "多选", icon: SquareDashedMousePointer },
  { id: "dimension", label: "添加尺寸", icon: Ruler },
];

const furniture: { id: Tool; label: string; icon: typeof PenLine }[] = [
  { id: "cabinet", label: "柜子", icon: Columns2 },
  { id: "sofa", label: "沙发", icon: Sofa },
  { id: "table", label: "桌子", icon: Square },
  { id: "stool", label: "凳子", icon: Circle },
  { id: "bed", label: "床", icon: BedDouble },
];

let furnitureCloseTimer = 0;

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
      {toolsBefore.map((tool) => (
        <ToolButton key={tool.id} id={tool.id} label={tool.label} icon={tool.icon} />
      ))}
      <BalconyButton />
      <FurnitureButton />
      {toolsAfter.map((tool) => (
        <ToolButton key={tool.id} id={tool.id} label={tool.label} icon={tool.icon} />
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

function ToolButton({ id, label, icon: Icon }: { id: Tool; label: string; icon: typeof PenLine }) {
  const editor = useEditor();
  return (
    <Button
      type="button"
      variant={editor.tool === id ? "default" : "outline"}
      className="tool-btn bg-white data-[variant=default]:bg-primary"
      onClick={() => editor.setTool(id === "multi" && editor.tool === "multi" ? "select" : id)}
    >
      <Icon />
      {label}
    </Button>
  );
}

function BalconyButton() {
  const editor = useEditor();
  const floor = floorOf(editor.project);
  return (
    <Button
      type="button"
      variant={editor.tool === "balcony" ? "default" : "outline"}
      className="tool-btn bg-white data-[variant=default]:bg-primary"
      onClick={() => {
        if (floor.level < 2) {
          editor.showToast("阳台用在二层及以上。");
          return;
        }
        editor.setTool("balcony");
      }}
    >
      <Fence />
      阳台
    </Button>
  );
}

function FurnitureButton() {
  const editor = useEditor();
  const fine = useFinePointer();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState({ top: 80, left: 88 });
  const active = furniture.some((item) => item.id === editor.tool);
  const placeBox = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    setBox({ top: rect.top, left: rect.right + 8 });
  };
  useEffect(() => {
    if (!open) return;
    placeBox();
    const onResize = () => placeBox();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [open]);
  const close = () => setOpen(false);
  const cancelClose = () => window.clearTimeout(furnitureCloseTimer);
  const leave = () => {
    if (!fine) return;
    cancelClose();
    furnitureCloseTimer = window.setTimeout(close, 280);
  };
  return (
    <>
      <Button
        ref={buttonRef}
        type="button"
        variant={active || open ? "default" : "outline"}
        className={`tool-btn bg-white data-[variant=default]:bg-primary ${open ? "relative z-50" : ""}`}
        onClick={() => setOpen((value) => !value)}
        onPointerEnter={cancelClose}
        onPointerLeave={leave}
      >
        <Armchair />
        家具
      </Button>
      {open && !fine ? (
        <button type="button" className="fixed inset-0 z-40 bg-black/20" aria-label="关闭家具" onClick={close} />
      ) : null}
      {open ? (
        <div
          className="fixed z-50 flex w-36 flex-col gap-1.5 rounded-2xl border border-border bg-[#fffdf8] p-2 shadow-lg"
          style={{ top: box.top, left: box.left }}
          onPointerEnter={cancelClose}
          onPointerLeave={leave}
        >
          {furniture.map((item) => (
            <Button
              key={item.id}
              type="button"
              variant={editor.tool === item.id ? "default" : "outline"}
              className="tool-btn bg-white data-[variant=default]:bg-primary"
              onClick={() => {
                editor.setTool(item.id);
                close();
              }}
            >
              <item.icon />
              {item.label}
            </Button>
          ))}
        </div>
      ) : null}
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
