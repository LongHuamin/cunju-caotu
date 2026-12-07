import { useEffect, useRef, useState } from "react";
import { Armchair, BedDouble, ChevronLeft, ChevronRight, Circle, Columns2, DoorOpen, Ellipsis, Fence, MousePointer2, PenLine, RectangleHorizontal, Redo2, Ruler, Sofa, Square, SquareDashedMousePointer, Trash2, TrendingUp, Undo2 } from "lucide-react";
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
const TOOLS_OPEN_KEY = "cunju-caotu-tools-open";
const NARROW_QUERY = "(max-width: 767px)";

function readToolsOpen(): boolean {
  try {
    return localStorage.getItem(TOOLS_OPEN_KEY) !== "0";
  } catch {
    return true;
  }
}

function rememberToolsOpen(open: boolean) {
  try {
    localStorage.setItem(TOOLS_OPEN_KEY, open ? "1" : "0");
  } catch {
    // The drawing still works if this browser refuses storage.
  }
}

export function Toolbar() {
  const editor = useEditor();
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW_QUERY).matches);
  const [open, setOpen] = useState(readToolsOpen);
  const furnitureOpen = useRef(false);
  const collapsed = narrow && !open;

  useEffect(() => {
    const media = window.matchMedia(NARROW_QUERY);
    const onChange = () => setNarrow(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const shell = document.querySelector(".app-shell");
    shell?.classList.toggle("tools-collapsed", collapsed);
    return () => shell?.classList.remove("tools-collapsed");
  }, [collapsed]);

  const setToolsOpen = (next: boolean) => {
    if (!next) furnitureOpen.current = false;
    setOpen(next);
    rememberToolsOpen(next);
  };

  const collapseAfterPick = () => {
    if (!narrow || furnitureOpen.current) return;
    setToolsOpen(false);
  };

  if (collapsed) {
    return (
      <Button
        type="button"
        variant="outline"
        className="tool-btn tools-reveal bg-white"
        aria-expanded={false}
        aria-label="展开工具"
        onClick={() => setToolsOpen(true)}
      >
        <ChevronRight />
        工具
      </Button>
    );
  }

  if (narrow) {
    return (
      <div className="pointer-events-auto max-h-[40vh] overflow-y-auto rounded-2xl border border-border bg-[#fbf7f1]/96 p-1.5 shadow-md">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            className="tool-btn bg-white"
            aria-expanded
            onClick={() => setToolsOpen(false)}
          >
            <ChevronLeft />
            收起
          </Button>
          {editor.mode === "2d" ? (
            <DrawTools onPicked={collapseAfterPick} onFurnitureOpen={(value) => { furnitureOpen.current = value; }} />
          ) : (
            <ViewTools />
          )}
          <StoryHeight compact />
          <MoreButton />
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col border-r border-border bg-[#fbf7f1]">
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2">
        <div className="grid grid-cols-1 gap-1.5">
          {editor.mode === "2d" ? (
            <DrawTools onPicked={collapseAfterPick} onFurnitureOpen={(value) => { furnitureOpen.current = value; }} />
          ) : (
            <ViewTools />
          )}
        </div>
        <div className="mt-auto grid gap-1.5 pt-1">
          <StoryHeight />
          <Button type="button" className="look-3d tool-btn w-full" onClick={() => editor.setMode(editor.mode === "2d" ? "3d" : "2d")}>
            {editor.mode === "2d" ? "看3D" : "看平面"}
          </Button>
          <MoreButton />
        </div>
      </div>
    </div>
  );
}

function DrawTools({ onPicked, onFurnitureOpen }: { onPicked: () => void; onFurnitureOpen: (open: boolean) => void }) {
  const editor = useEditor();
  return (
    <>
      {toolsBefore.map((tool) => (
        <ToolButton key={tool.id} id={tool.id} label={tool.label} icon={tool.icon} onPicked={onPicked} />
      ))}
      <BalconyButton onPicked={onPicked} />
      <FurnitureButton onPicked={onPicked} onOpenChange={onFurnitureOpen} />
      {toolsAfter.map((tool) => (
        <ToolButton key={tool.id} id={tool.id} label={tool.label} icon={tool.icon} onPicked={onPicked} />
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

function ToolButton({ id, label, icon: Icon, onPicked }: { id: Tool; label: string; icon: typeof PenLine; onPicked: () => void }) {
  const editor = useEditor();
  return (
    <Button
      type="button"
      variant={editor.tool === id ? "default" : "outline"}
      className="tool-btn bg-white data-[variant=default]:bg-primary"
      onClick={() => {
        editor.setTool(id === "multi" && editor.tool === "multi" ? "select" : id);
        onPicked();
      }}
    >
      <Icon />
      {label}
    </Button>
  );
}

function BalconyButton({ onPicked }: { onPicked: () => void }) {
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
        onPicked();
      }}
    >
      <Fence />
      阳台
    </Button>
  );
}

function FurnitureButton({ onPicked, onOpenChange }: { onPicked: () => void; onOpenChange: (open: boolean) => void }) {
  const editor = useEditor();
  const fine = useFinePointer();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const setMenu = (next: boolean) => {
    setOpen(next);
    onOpenChange(next);
  };
  const [box, setBox] = useState({ top: 80, left: 88 });
  const active = furniture.some((item) => item.id === editor.tool);
  const placeBox = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const menuWidth = 148;
    const narrowScreen = window.matchMedia(NARROW_QUERY).matches;
    if (!narrowScreen) {
      setBox({ top: rect.top, left: rect.right + 8 });
      return;
    }
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8));
    const below = rect.bottom + 6;
    const top = below + 220 > window.innerHeight ? Math.max(8, rect.top - 220) : below;
    setBox({ top, left });
  };
  useEffect(() => {
    if (!open) return;
    placeBox();
    const onResize = () => placeBox();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [open]);
  const close = () => setMenu(false);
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
        onClick={() => setMenu(!open)}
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
                onPicked();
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
      <Button type="button" variant={editor.viewFloors === floorOf(editor.project).level ? "default" : "outline"} className="tool-btn data-[variant=outline]:bg-white" onClick={() => editor.setViewFloors(floorOf(editor.project).level)}>本层</Button>
      <Button type="button" variant="outline" className="tool-btn bg-white" onClick={() => api()?.yaw(0.45)}>左转</Button>
      <Button type="button" variant="outline" className="tool-btn bg-white" onClick={() => api()?.yaw(-0.45)}>右转</Button>
      <Button type="button" variant="outline" className="tool-btn bg-white" onClick={() => api()?.top()}>俯视</Button>
      <Button type="button" variant="outline" className="tool-btn bg-white" onClick={() => api()?.south()}>从南看</Button>
      <Button type="button" variant="outline" className="tool-btn bg-white" onClick={() => api()?.reset()}>复位</Button>
    </>
  );
}

function StoryHeight({ compact = false }: { compact?: boolean }) {
  const editor = useEditor();
  const floor = floorOf(editor.project);
  if (compact) {
    return (
      <div className="flex h-11 items-center gap-1 rounded-xl border border-border bg-white px-2">
        <span className="text-xs font-bold">层高</span>
        <span className="text-sm font-bold tabular-nums">{formatMeters(floor.storyHeight)}</span>
        <Button type="button" variant="outline" className="step-btn" aria-label="降低层高" onClick={() => editor.nudgeStory(-LIMITS.storyStep)}>－</Button>
        <Button type="button" variant="outline" className="step-btn" aria-label="升高层高" onClick={() => editor.nudgeStory(LIMITS.storyStep)}>＋</Button>
      </div>
    );
  }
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
