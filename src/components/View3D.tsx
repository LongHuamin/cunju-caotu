import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { buildHouse, disposeObject } from "@/components/buildHouse";
import { buildingAreaLines } from "@/lib/building-area";
import { formatArea } from "@/lib/geometry";
import type { HouseViewApi } from "@/lib/view-api";
import { useEditor } from "@/state/editor-context";
import { Button } from "@/components/ui/button";

export function View3D() {
  const editor = useEditor();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const [failed, setFailed] = useState(false);
  const live = useRef(editor);
  const rebuildRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    live.current = editor;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    } catch {
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor("#d5e2ee");

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#d5e2ee");
    scene.add(new THREE.AmbientLight(0xffffff, 0.48));
    scene.add(new THREE.HemisphereLight(0xfff4e8, 0xcbb8a4, 0.42));
    const sun = new THREE.DirectionalLight(0xfff1df, 1.2);
    sun.position.set(14, 24, 10);
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0xd7e6f6, 0.28);
    fill.position.set(-12, 10, -8);
    scene.add(fill);

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
    camera.position.set(12, 10, 14);
    const controls = new OrbitControls(camera, canvas);
    controls.enabled = !live.current.viewLocked;
    controlsRef.current = controls;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minDistance = 2;
    controls.maxDistance = 80;
    controls.target.set(5, 1.4, 5);

    const house = new THREE.Group();
    scene.add(house);
    let fitted = false;
    let previousView: "all" | number = "all";

    const fit = () => {
      const structure = house.getObjectByName("structure") ?? house;
      const box = new THREE.Box3().setFromObject(structure);
      if (box.isEmpty()) return;
      box.expandByScalar(0.45);
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const radius = Math.max(size.x, size.y, size.z, 2);
      controls.target.copy(center);
      camera.position.copy(center.clone().add(new THREE.Vector3(radius * 0.9, radius * 0.62, radius * 1.12)));
      camera.lookAt(controls.target);
      controls.update();
    };

    const aim = (phi: number, theta: number) => {
      const offset = camera.position.clone().sub(controls.target);
      const spherical = new THREE.Spherical().setFromVector3(offset);
      spherical.phi = phi;
      spherical.theta = theta;
      offset.setFromSpherical(spherical);
      camera.position.copy(controls.target).add(offset);
      camera.lookAt(controls.target);
      controls.update();
    };

    const rebuild = () => {
      disposeObject(house);
      house.clear();
      const current = live.current;
      const mode = typeof current.viewFloors === "number" ? current.viewFloors : "all";
      house.add(buildHouse(current.project, mode, current.showDimensions3d));
      const changed = mode !== previousView;
      const fromAll = previousView === "all";
      previousView = mode;
      if (!fitted) {
        fit();
        fitted = true;
        return;
      }
      if (!changed) return;
      const structure = house.getObjectByName("structure") ?? house;
      const box = new THREE.Box3().setFromObject(structure);
      if (box.isEmpty()) return;
      const center = box.getCenter(new THREE.Vector3());
      const shiftY = center.y - controls.target.y;
      controls.target.y += shiftY;
      camera.position.y += shiftY;
      if (fromAll && mode !== "all") {
        const offset = camera.position.clone().sub(controls.target);
        const spherical = new THREE.Spherical().setFromVector3(offset);
        if (spherical.phi > 1.05) {
          spherical.phi = 0.92;
          offset.setFromSpherical(spherical);
          camera.position.copy(controls.target).add(offset);
        }
      }
      camera.lookAt(controls.target);
      controls.update();
    };

    const api: HouseViewApi = {
      yaw: (delta) => {
        const offset = camera.position.clone().sub(controls.target);
        const spherical = new THREE.Spherical().setFromVector3(offset);
        spherical.theta += delta;
        offset.setFromSpherical(spherical);
        camera.position.copy(controls.target).add(offset);
        camera.lookAt(controls.target);
        controls.update();
      },
      top: () => aim(0.12, camera.position.clone().sub(controls.target).length() ? new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)).theta : 0),
      south: () => aim(Math.PI / 2.35, 0),
      reset: () => fit(),
    };
    const viewApi = live.current.viewApi;
    viewApi.current = api;
    rebuildRef.current = rebuild;
    rebuild();

    let frame = 0;
    const loop = () => {
      frame = requestAnimationFrame(loop);
      controls.update();
      renderer.render(scene, camera);
    };
    loop();

    const resize = () => {
      const parent = canvas.parentElement;
      const width = parent?.clientWidth ?? canvas.clientWidth;
      const height = parent?.clientHeight ?? canvas.clientHeight;
      if (width < 2 || height < 2) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas.parentElement ?? canvas);
    resize();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      disposeObject(house);
      renderer.dispose();
      if (viewApi.current === api) viewApi.current = null;
      controlsRef.current = null;
      rebuildRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (controlsRef.current) controlsRef.current.enabled = !editor.viewLocked;
  }, [editor.viewLocked]);

  useEffect(() => {
    rebuildRef.current?.();
  }, [editor.project, editor.viewFloors, editor.showDimensions3d]);

  const areaLines = useMemo(
    () => buildingAreaLines(editor.project, "all"),
    [editor.project],
  );
  const anyWalls = editor.project.floors.some((floor) => floor.walls.length > 0);
  const isolated = typeof editor.viewFloors === "number"
    ? editor.project.floors.find((floor) => floor.level === editor.viewFloors) ?? null
    : null;
  const showingCurrentEmpty = isolated != null && isolated.walls.length === 0;

  return (
    <div className="absolute inset-0 bg-[#d5e2ee]">
      <canvas ref={canvasRef} className="h-full w-full touch-none" />
      {failed ? (
        <div className="absolute inset-6 flex items-center justify-center rounded-3xl bg-white/95 p-5 text-center">
          <div>
            <div className="text-lg font-bold">这台手机打不开立体图</div>
            <p className="mt-2 text-sm text-muted-foreground">平面图还可以继续画。可以换一台手机，或用系统浏览器打开。</p>
            <Button type="button" className="tool-btn mt-4" onClick={() => editor.setMode("2d")}>返回平面</Button>
          </div>
        </div>
      ) : null}
      {!failed && (!anyWalls || showingCurrentEmpty) ? (
        <div className="absolute inset-x-4 top-4 rounded-2xl bg-white/95 p-4 shadow-sm">
          <div className="font-bold">{showingCurrentEmpty ? "这一层还没有墙" : "还没有可以立起来的墙"}</div>
          <p className="mt-1 text-sm text-muted-foreground">先回到平面图，画出闭合的几面墙，再来看整栋房子。</p>
          <Button type="button" className="tool-btn mt-3" onClick={() => editor.setMode("2d")}>回去画墙</Button>
        </div>
      ) : null}
      <button
        type="button"
        aria-pressed={editor.showDimensions3d}
        className={`pointer-events-auto absolute top-3 right-3 rounded-xl px-3 py-2 text-sm font-bold shadow-sm ring-1 ring-black/5 ${editor.showDimensions3d ? "bg-[#241f1b] text-white" : "bg-white text-[#8a8178]"}`}
        onClick={() => editor.setShowDimensions3d(!editor.showDimensions3d)}
      >
        显示尺寸 {editor.showDimensions3d ? "开" : "关"}
      </button>
      {areaLines.length > 0 ? (
        <div className="pointer-events-none absolute top-3 left-3 rounded-2xl bg-white/94 px-3 py-2 shadow-sm ring-1 ring-black/5">
          {areaLines.map((line) => (
            <div key={line.title} className="text-sm font-bold text-[#241f1b]">
              {line.title} 约 {formatArea(line.area)}
            </div>
          ))}
          <div className="mt-0.5 text-[11px] text-muted-foreground">外墙外皮估算，不是测绘面积</div>
        </div>
      ) : null}
      <div className="pointer-events-none absolute bottom-20 left-3 rounded-xl bg-white/90 px-3 py-2 text-xs text-muted-foreground md:bottom-3">
        一个手指转动，两指缩放
      </div>
    </div>
  );
}
