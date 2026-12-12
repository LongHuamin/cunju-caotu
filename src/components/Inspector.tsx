import { useEffect, useState } from "react";
import { formatArea, formatMeters } from "@/lib/geometry";
import { floorOf, roomDisplayName, wallLength } from "@/lib/project";
import { findRooms } from "@/lib/rooms";
import { FIXTURE_LABEL, LIMITS, ROOM_NAME_PRESETS, type FixtureKind } from "@/lib/types";
import { stairLayout } from "@/lib/stair";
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
          一个手指转动，两指可以放大。下面也有「左转」「俯视」「从南看」。墙面是红砖。左上角是建筑面积，按外墙外皮估算。每一层会按层高叠在一起。
        </p>
      </section>
    );
  }

  const placing = editor.tool === "door" || editor.tool === "window";
  if (!selection && placing) {
    return <OpeningMetrics kind={editor.tool === "door" ? "door" : "window"} />;
  }
  if (!selection && (editor.tool === "stair" || editor.tool === "cabinet" || editor.tool === "sofa" || editor.tool === "table" || editor.tool === "stool" || editor.tool === "bed")) {
    return <FixtureMetrics kind={editor.tool} />;
  }

  if (!selection) {
    if (!desktop) return null;
    return (
      <section className="p-4">
        <h2 className="text-base font-bold">怎么画</h2>
        <ol className="mt-3 space-y-2 text-sm leading-6 text-muted-foreground">
          <li>1. 点「画墙」，按住拖出一道墙。用「移动」拖两端的圆点，可以拉长或缩短。</li>
          <li>2. 围成闭合的一圈，就会出现房间。点房间可以起名。</li>
          <li>3. 点「门」或「窗」放在墙上。点「楼梯」「柜子」「沙发」「桌子」「凳子」「床」，再点在地面上。</li>
          <li>4. 点「添加尺寸」，再点两个位置，标出它们之间的距离。点「多选」可以一次删掉几面墙或几条尺寸。</li>
          <li>5. 顶上可以加楼层。点「看3D」把每一层叠在一起看。手机上这个按钮在屏幕底部。</li>
        </ol>
      </section>
    );
  }

  if (selection.type === "balcony" && selection.ids.length === 1) {
    const balcony = floor.balconies.find((item) => item.id === selection.ids[0]);
    if (!balcony) return null;
    return (
      <section className="space-y-3 p-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">阳台</h2>
            <p className="text-xs text-muted-foreground">贴着外墙拖出挑出的距离。栏杆大约 1100 毫米，可以改。</p>
          </div>
          <Button type="button" variant="destructive" onClick={editor.deleteSelection}>删除</Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <MmField label="进深" value={balcony.depth} onCommit={(mm) => editor.patchBalcony(balcony.id, { depth: mm })} />
          <MmField label="栏杆" value={balcony.railing} onCommit={(mm) => editor.patchBalcony(balcony.id, { railing: mm })} />
        </div>
      </section>
    );
  }

  if (selection.type === "balcony") {
    return (
      <section className="space-y-3 p-3">
        <h2 className="text-base font-bold">已选 {selection.ids.length} 个阳台</h2>
        <Button type="button" variant="destructive" className="h-11 w-full font-bold" onClick={editor.deleteSelection}>删除</Button>
      </section>
    );
  }

  if (selection.type === "fixture" && selection.ids.length === 1) {
    const fixture = floor.fixtures.find((item) => item.id === selection.ids[0]);
    if (!fixture) return null;
    return (
      <section className="space-y-3 p-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">{FIXTURE_LABEL[fixture.kind]}</h2>
            <p className="text-xs text-muted-foreground">拖动可以挪位置。左转、右转每次 15 度，手机上不用键盘。</p>
          </div>
          <Button type="button" variant="destructive" onClick={editor.deleteSelection}>删除</Button>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="h-11 flex-1 bg-white font-bold" onClick={() => editor.patchFixture(fixture.id, { rotation: fixture.rotation - Math.PI / 12 })}>左转</Button>
          <Button type="button" variant="outline" className="h-11 flex-1 bg-white font-bold" onClick={() => editor.patchFixture(fixture.id, { rotation: fixture.rotation + Math.PI / 12 })}>右转</Button>
        </div>
        {fixture.kind === "stair" ? (
          <StairFields source={fixture} onChange={(patch) => editor.patchFixture(fixture.id, patch)} />
        ) : (
          <FixtureFields
            kind={fixture.kind}
            width={fixture.width}
            depth={fixture.depth}
            height={fixture.height}
            onChange={(patch) => editor.patchFixture(fixture.id, patch)}
          />
        )}
      </section>
    );
  }

  if (selection.type === "fixture") {
    return (
      <section className="space-y-3 p-3">
        <h2 className="text-base font-bold">已选 {selection.ids.length} 件</h2>
        <p className="text-xs text-muted-foreground">可以一次删除这些家具。</p>
        <Button type="button" variant="destructive" className="h-11 w-full font-bold" onClick={editor.deleteSelection}>删除</Button>
      </section>
    );
  }

  if (selection.type === "dimension" || selection.type === "group") {
    const dimIds = selection.type === "dimension" ? selection.ids : selection.dimensions;
    const wallCount = selection.type === "group" ? selection.walls.length : 0;
    const fixtureCount = selection.type === "group" ? selection.fixtures.length : 0;
    const balconyCount = selection.type === "group" ? selection.balconies.length : 0;
    const dims = floor.dimensions.filter((item) => dimIds.includes(item.id));
    const length = dims.reduce((sum, item) => sum + Math.hypot(item.b.x - item.a.x, item.b.y - item.a.y), 0);
    const title = selection.type === "group"
      ? `已选 ${wallCount} 面墙、${dims.length} 条尺寸、${fixtureCount} 件家具、${balconyCount} 个阳台`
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
          <div className="space-y-2">
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="h-11 flex-1 bg-white font-bold" onClick={() => editor.patchOpening(opening.id, (item) => ({ swing: item.swing === 1 ? -1 : 1 }), "swing")}>
                换开向
              </Button>
              {opening.double ? null : (
                <Button type="button" variant="outline" className="h-11 flex-1 bg-white font-bold" onClick={() => editor.patchOpening(opening.id, (item) => ({ hinge: item.hinge === "a" ? "b" : "a" }), "hinge")}>
                  换合页
                </Button>
              )}
            </div>
            <Button
              type="button"
              variant={opening.double ? "default" : "outline"}
              aria-pressed={opening.double === true}
              className="h-11 w-full font-bold data-[variant=outline]:bg-white"
              onClick={() => editor.patchOpening(opening.id, (item) => ({ double: item.double !== true }), "double")}
            >
              双开门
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
      {kind === "door" ? (
        <Button
          type="button"
          variant={size.double ? "default" : "outline"}
          aria-pressed={size.double === true}
          className="h-11 w-full font-bold data-[variant=outline]:bg-white"
          onClick={() => editor.setOpeningSize("door", { double: size.double !== true })}
        >
          双开门
        </Button>
      ) : null}
    </section>
  );
}

function FixtureMetrics({ kind }: { kind: FixtureKind }) {
  const editor = useEditor();
  const size = editor.fixtureSize[kind];
  return (
    <section className="space-y-3 p-3">
      <div>
        <h2 className="text-base font-bold">放{FIXTURE_LABEL[kind]}</h2>
        <p className="text-xs text-muted-foreground">
          {kind === "stair"
            ? "点在地面上放下折叠双跑楼梯。两跑之间有平台，默认平台深 1.2 米、单跑长 2.7 米。提升高度一般等于层高。"
            : kind === "table" || kind === "stool"
              ? "点在地面上放下。尺寸按毫米填写，高度会留下来。"
              : "点在地面上放下。靠近墙时，背面或床头会贴着墙。选中后可以改毫米尺寸。"}
        </p>
      </div>
      {kind === "stair" ? (
        <StairFields
          source={size}
          onChange={(patch) => editor.setFixtureSize("stair", patch)}
        />
      ) : (
        <FixtureFields kind={kind} width={size.width} depth={size.depth} height={size.height} onChange={(patch) => editor.setFixtureSize(kind, patch)} />
      )}
    </section>
  );
}

function StairFields({
  source,
  onChange,
}: {
  source: { width: number; depth: number; height: number; flightWidth?: number; flightLength?: number; landingDepth?: number };
  onChange: (patch: { flightWidth?: number; flightLength?: number; landingDepth?: number; height?: number }) => void;
}) {
  const layout = stairLayout(source);
  const fields = [
    { label: "单跑宽度", value: Math.round(layout.flightWidth), key: "flightWidth" as const },
    { label: "梯段长度", value: Math.round(layout.flightLength), key: "flightLength" as const },
    { label: "平台深度", value: Math.round(layout.landingDepth), key: "landingDepth" as const },
    { label: "提升", value: source.height, key: "height" as const },
  ];
  return (
    <div className="flex flex-wrap gap-2">
      {fields.map((field) => (
        <MmField key={field.label} label={field.label} value={field.value} onCommit={(mm) => onChange({ [field.key]: mm })} />
      ))}
    </div>
  );
}

function FixtureFields({
  kind,
  width,
  depth,
  height,
  onChange,
}: {
  kind: FixtureKind;
  width: number;
  depth: number;
  height: number;
  onChange: (patch: { width?: number; depth?: number; height?: number }) => void;
}) {
  const labels: Record<FixtureKind, [string, string, string]> = {
    stair: ["梯宽", "进深", "提升"],
    cabinet: ["柜宽", "柜深", "高度"],
    sofa: ["沙发宽", "沙发深", "高度"],
    table: ["桌长", "桌宽", "桌高"],
    stool: ["凳长", "凳宽", "凳高"],
    bed: ["床宽", "床长", "床高"],
  };
  const [acrossLabel, runLabel, heightLabel] = labels[kind];
  const fields = kind === "bed"
    ? [
        { label: "床长", value: depth, key: "depth" as const },
        { label: "床宽", value: width, key: "width" as const },
        { label: "床高", value: height, key: "height" as const },
      ]
    : [
        { label: acrossLabel, value: width, key: "width" as const },
        { label: runLabel, value: depth, key: "depth" as const },
        { label: heightLabel, value: height, key: "height" as const },
      ];
  return (
    <div className="flex flex-wrap gap-2">
      {fields.map((field) => (
        <MmField key={field.label} label={field.label} value={field.value} onCommit={(mm) => onChange({ [field.key]: mm })} />
      ))}
    </div>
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
  const [focused, setFocused] = useState(false);
  if (!focused && source !== value) {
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
          onFocus={() => setFocused(true)}
          onChange={(event) => setText(event.target.value.replace(/[^\d]/g, "").slice(0, 5))}
          onBlur={(event) => {
            setFocused(false);
            const typed = event.currentTarget.value.replace(/[^\d]/g, "");
            if (typed === "") {
              setText(String(value));
              return;
            }
            const next = Number(typed);
            setText(String(next));
            setSource(next);
            onCommit(next);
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
