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
          一个手指转动，两指可以放大。下面也有「左转」「俯视」「从南看」。一层和二层会叠在一起，层高就是两层之间的高度。
        </p>
      </section>
    );
  }

  if (!selection) {
    if (!desktop) return null;
    return (
      <section className="p-4">
        <h2 className="text-base font-bold">怎么画</h2>
        <ol className="mt-3 space-y-2 text-sm leading-6 text-muted-foreground">
          <li>1. 点「画墙」，按住拖出一道墙。松手后接着拖下一道，端点靠近会自动接上。</li>
          <li>2. 围成闭合的一圈，就会出现房间。点房间可以起名。</li>
          <li>3. 点「门」或「窗」，再点在墙上。点选中后可以改宽高。</li>
          <li>4. 点「多选」可以点几面墙，或框选，然后一次删除。</li>
          <li>5. 右上角「看3D」看整栋。画完一层，可以切到二层继续。</li>
        </ol>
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
            <p className="text-xs text-muted-foreground">{Math.round(length)} 毫米。拖墙身可以平移，拖圆点可以改拐角。</p>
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
            <p className="text-xs text-muted-foreground">点住可以沿墙挪动。尺寸每次 5 厘米。</p>
          </div>
          <Button type="button" variant="destructive" onClick={editor.deleteSelection}>删除</Button>
        </div>
        <div className="flex flex-wrap gap-3">
          <Stepper
            label={isDoor ? "门宽" : "窗宽"}
            value={formatMeters(opening.width)}
            hint={`${opening.width}mm`}
            onDec={() => editor.patchOpening(opening.id, (item) => ({ width: item.width - 50 }), "width")}
            onInc={() => editor.patchOpening(opening.id, (item) => ({ width: item.width + 50 }), "width")}
            decLabel="改窄"
            incLabel="改宽"
          />
          <Stepper
            label={isDoor ? "门高" : "窗高"}
            value={formatMeters(opening.height)}
            hint={`${opening.height}mm`}
            onDec={() => editor.patchOpening(opening.id, (item) => ({ height: item.height - 50 }), "height")}
            onInc={() => editor.patchOpening(opening.id, (item) => ({ height: item.height + 50 }), "height")}
            decLabel="改矮"
            incLabel="改高"
          />
          <Stepper
            label={isDoor ? "门槛" : "窗台"}
            value={formatMeters(opening.sill)}
            hint={`${opening.sill}mm`}
            onDec={() => editor.patchOpening(opening.id, (item) => ({ sill: item.sill - 50 }), "sill")}
            onInc={() => editor.patchOpening(opening.id, (item) => ({ sill: item.sill + 50 }), "sill")}
            decLabel="降低"
            incLabel="升高"
          />
        </div>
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
