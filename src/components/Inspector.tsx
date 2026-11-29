import { useEffect, useState } from "react";
import { formatArea, formatMeters } from "@/lib/geometry";
import { floorOf, roomDisplayName, wallLength } from "@/lib/project";
import { findRooms } from "@/lib/rooms";
import { LIMITS, ROOM_NAME_PRESETS } from "@/lib/types";
import { useEditor } from "@/state/editor-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Stepper } from "@/components/Stepper";

export function Inspector() {
  const editor = useEditor();
  const desktop = useDesktop();
  const floor = floorOf(editor.project);
  const selection = editor.selection;

  if (editor.mode === "3d") {
    if (!desktop) return null;
    return (
      <section className="p-4">
        <h2 className="text-base font-bold">看着房子转一转</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          一个手指转动，两指可以放大。下面也有「左转」「俯视」「从南看」。墙面是红砖。左上角是建筑面积，按外墙外皮估算。一层和二层会叠在一起，层高就是两层之间的高度。
        </p>
      </section>
    );
  }

  const placing = editor.tool === "door" || editor.tool === "window";
  if (!selection && placing) {
    return <OpeningMetrics kind={editor.tool === "door" ? "door" : "window"} />;
  }

  if (!selection) {
    if (!desktop) return null;
    return (
      <section className="p-4">
        <h2 className="text-base font-bold">怎么画</h2>
        <ol className="mt-3 space-y-2 text-sm leading-6 text-muted-foreground">
          <li>1. 点「画墙」，按住拖出一道墙。用「移动」拖两端的圆点，可以拉长或缩短。</li>
          <li>2. 围成闭合的一圈，就会出现房间。点房间可以起名。</li>
          <li>3. 点「门」或「窗」，先填毫米尺寸，再点在墙上。</li>
          <li>4. 点「添加尺寸」，再点两个位置，标出它们之间的距离。点「多选」可以一次删掉几面墙或几条尺寸。</li>
          <li>5. 左侧「看3D」看整栋。画完一层，可以切到二层继续。</li>
        </ol>
      </section>
    );
  }

  if (selection.type === "dimension" || selection.type === "group") {
    const dimIds = selection.type === "dimension" ? selection.ids : selection.dimensions;
    const wallCount = selection.type === "group" ? selection.walls.length : 0;
    const dims = floor.dimensions.filter((item) => dimIds.includes(item.id));
    const length = dims.reduce((sum, item) => sum + Math.hypot(item.b.x - item.a.x, item.b.y - item.a.y), 0);
    const title = selection.type === "group"
      ? `已选 ${wallCount} 面墙、${dims.length} 条尺寸`
      : dims.length > 1
        ? `已选 ${dims.length} 条尺寸`
        : `尺寸 · ${formatMeters(length)}`;
    return (
      <section className="space-y-3 p-3">
        <div>
          <h2 className="text-base font-bold">{title}</h2>
          <p className="text-xs text-muted-foreground">这条尺寸记在你点的两个点上。点「删除」可以去掉。多选时可以框选几条一起删。</p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="destructive" className="h-11 flex-1 font-bold" onClick={editor.deleteSelection}>
            删除
          </Button>
          <Button type="button" variant="outline" className="h-11 flex-1 bg-white font-bold" onClick={() => editor.select(null)}>
            取消选择
          </Button>
        </div>
      </section>
    );
  }

  if (selection.type === "wall" && selection.ids.length > 1) {
    const count = selection.ids.length;
    return (
      <section className="space-y-3 p-3">
        <div>
          <h2 className="text-base font-bold">已选 {count} 面墙</h2>
          <p className="text-xs text-muted-foreground">再点一面可以去掉。删除时，这些墙上的门和窗会一起去掉。</p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="destructive" className="h-11 flex-1 font-bold" onClick={editor.deleteSelection}>
            删除这 {count} 面
          </Button>
          <Button type="button" variant="outline" className="h-11 flex-1 bg-white font-bold" onClick={() => editor.select(null)}>
            取消选择
          </Button>
        </div>
      </section>
    );
  }

  if (selection.type === "wall") {
    const wall = floor.walls.find((item) => item.id === selection.ids[0]);
    if (!wall) return null;
    const length = wallLength(wall);
    return (
      <section className="space-y-3 p-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">墙 · {formatMeters(length)}</h2>
            <p className="text-xs text-muted-foreground">{Math.round(length)} 毫米。拖圆点只拉长或缩短这一面墙，接在这个点上的其他墙留在原地。</p>
          </div>
          <Button type="button" variant="destructive" onClick={editor.deleteSelection}>删除</Button>
        </div>
        <div className="flex flex-wrap gap-3">
          <Stepper
            label="墙长"
            value={formatMeters(length)}
            hint="每次 0.10 米"
            onDec={() => editor.nudgeWallLength(wall.id, -100)}
            onInc={() => editor.nudgeWallLength(wall.id, 100)}
            decLabel="缩短这面墙"
            incLabel="加长这面墙"
          />
          <Stepper
            label="墙厚"
            value={`${wall.thickness}mm`}
            onDec={() => editor.nudgeWallThickness(wall.id, -LIMITS.thicknessStep)}
            onInc={() => editor.nudgeWallThickness(wall.id, LIMITS.thicknessStep)}
            decLabel="墙改薄"
            incLabel="墙改厚"
          />
        </div>
      </section>
    );
  }

  if (selection.type === "opening") {
    const opening = floor.openings.find((item) => item.id === selection.id);
    if (!opening) return null;
    const isDoor = opening.kind === "door";
    return (
      <section className="space-y-3 p-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">{isDoor ? "门" : "窗"}</h2>
            <p className="text-xs text-muted-foreground">直接填写毫米。点住可以沿墙挪动。</p>
          </div>
          <Button type="button" variant="destructive" onClick={editor.deleteSelection}>删除</Button>
        </div>
        <SizeFields
          kind={opening.kind}
          width={opening.width}
          height={opening.height}
          sill={opening.sill}
          onChange={(patch) => editor.patchOpening(opening.id, () => patch, `size-${opening.id}-${Object.keys(patch).join("")}`)}
        />
        {isDoor ? (
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="h-11 flex-1 bg-white font-bold" onClick={() => editor.patchOpening(opening.id, (item) => ({ swing: item.swing === 1 ? -1 : 1 }), "swing")}>
              换开向
            </Button>
            <Button type="button" variant="outline" className="h-11 flex-1 bg-white font-bold" onClick={() => editor.patchOpening(opening.id, (item) => ({ hinge: item.hinge === "a" ? "b" : "a" }), "hinge")}>
              换合页
            </Button>
          </div>
        ) : null}
      </section>
    );
  }

  const rooms = findRooms(floor.walls);
  const room = rooms.find((item) => item.key === selection.key);
  if (!room) return null;
  return <RoomEditor roomKey={room.key} area={room.area} name={roomDisplayName(floor.labels, room.polygon)} />;
}

function OpeningMetrics({ kind }: { kind: "door" | "window" }) {
  const editor = useEditor();
  const size = kind === "door" ? editor.doorSize : editor.windowSize;
  return (
    <section className="space-y-3 p-3">
      <div>
        <h2 className="text-base font-bold">{kind === "door" ? "放门" : "放窗"}</h2>
        <p className="text-xs text-muted-foreground">先填好毫米，再点在墙上。也可以点常用尺寸。</p>
      </div>
      <SizeFields kind={kind} width={size.width} height={size.height} sill={size.sill} onChange={(patch) => editor.setOpeningSize(kind, patch)} />
    </section>
  );
}

function SizeFields({
  kind,
  width,
  height,
  sill,
  onChange,
}: {
  kind: "door" | "window";
  width: number;
  height: number;
  sill: number;
  onChange: (patch: { width?: number; height?: number; sill?: number }) => void;
}) {
  const widths = kind === "door" ? [800, 900, 1000, 1200, 1500] : [600, 900, 1200, 1500, 1800];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <MmField label={kind === "door" ? "门宽" : "窗宽"} value={width} onCommit={(mm) => onChange({ width: mm })} />
        <MmField label={kind === "door" ? "门高" : "窗高"} value={height} onCommit={(mm) => onChange({ height: mm })} />
        <MmField label={kind === "door" ? "门槛" : "窗台"} value={sill} onCommit={(mm) => onChange({ sill: mm })} />
      </div>
      <div className="flex flex-wrap gap-2">
        {widths.map((preset) => (
          <Button
            key={preset}
            type="button"
            variant={width === preset ? "default" : "outline"}
            className="h-10 font-bold data-[variant=outline]:bg-white"
            onClick={() => onChange({ width: preset })}
          >
            {preset}mm
          </Button>
        ))}
      </div>
    </div>
  );
}

function MmField({ label, value, onCommit }: { label: string; value: number; onCommit: (mm: number) => void }) {
  const [text, setText] = useState(String(value));
  const [source, setSource] = useState(value);
  if (source !== value) {
    setSource(value);
    setText(String(value));
  }
  return (
    <label className="min-w-28 flex-1">
      <span className="text-[11px] text-muted-foreground">{label}</span>
      <span className="mt-1 flex items-center gap-1">
        <Input
          inputMode="numeric"
          className="h-12 bg-white text-base"
          aria-label={label}
          value={text}
          onChange={(event) => setText(event.target.value.replace(/[^\d]/g, "").slice(0, 5))}
          onBlur={() => {
            if (text === "") {
              setText(String(value));
              return;
            }
            onCommit(Number(text));
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
        />
        <span className="text-sm font-bold">mm</span>
      </span>
    </label>
  );
}

function RoomEditor({ roomKey, area, name }: { roomKey: string; area: number; name: string }) {
  const editor = useEditor();
  const [draft, setDraft] = useState(name);
  const [source, setSource] = useState({ roomKey, name });
  if (source.roomKey !== roomKey || source.name !== name) {
    setSource({ roomKey, name });
    setDraft(name);
  }
  return (
    <section className="space-y-3 p-3">
      <div>
        <h2 className="text-base font-bold">房间 · 约 {formatArea(area)}</h2>
        <p className="text-xs text-muted-foreground">面积按墙中线估算，给家里讨论用。</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="room-name">房间名称</Label>
        <Input
          id="room-name"
          value={draft}
          placeholder="比如：堂屋"
          className="h-12 bg-white text-base"
          maxLength={12}
          onChange={(event) => {
            setDraft(event.target.value);
            editor.setRoomName(roomKey, event.target.value);
          }}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {ROOM_NAME_PRESETS.map((preset) => (
          <Button
            key={preset}
            type="button"
            variant={draft === preset ? "default" : "outline"}
            className="h-10 font-bold data-[variant=outline]:bg-white"
            onClick={() => {
              setDraft(preset);
              editor.setRoomName(roomKey, preset);
            }}
          >
            {preset}
          </Button>
        ))}
      </div>
    </section>
  );
}

function useDesktop() {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)");
    const apply = () => setDesktop(media.matches);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);
  return desktop;
}
