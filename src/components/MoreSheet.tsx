import { useRef } from "react";
import { formatMeters } from "@/lib/geometry";
import { LIMITS } from "@/lib/types";
import { useEditor } from "@/state/editor-context";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Stepper } from "@/components/Stepper";

export function MoreSheet() {
  const editor = useEditor();
  const fileRef = useRef<HTMLInputElement>(null);
  const other = editor.project.activeFloor === 1 ? "二层" : "一层";
  return (
    <Dialog open={editor.moreOpen} onOpenChange={editor.setMoreOpen}>
      <DialogContent className="top-auto bottom-0 max-h-[86dvh] w-full max-w-none translate-y-0 overflow-y-auto rounded-t-3xl rounded-b-none p-4 sm:top-1/2 sm:bottom-auto sm:max-w-md sm:translate-y-[-50%] sm:rounded-3xl">
        <DialogHeader>
          <DialogTitle className="text-lg">更多</DialogTitle>
          <DialogDescription>尺寸在屏幕上用米显示，里面按毫米算。刷新后图纸还在。</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 text-sm">
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-muted px-3 py-2">
            <div>
              <div className="font-bold">新墙厚度</div>
              <div className="text-xs text-muted-foreground">刚画的墙用这个厚度，常见是 240 毫米。</div>
            </div>
            <Stepper
              label="墙厚"
              value={`${editor.defaultThickness}mm`}
              onDec={() => editor.setDefaultThickness(editor.defaultThickness - LIMITS.thicknessStep)}
              onInc={() => editor.setDefaultThickness(editor.defaultThickness + LIMITS.thicknessStep)}
              decLabel="新墙改薄"
              incLabel="新墙改厚"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {[120, 180, 240, 370].map((thickness) => (
              <Button key={thickness} type="button" variant={editor.defaultThickness === thickness ? "default" : "outline"} className="h-10 font-bold data-[variant=outline]:bg-white" onClick={() => editor.setDefaultThickness(thickness)}>
                {thickness}mm
              </Button>
            ))}
            <Button type="button" variant="outline" className="h-10 bg-white" onClick={editor.applyThicknessToFloor}>这层都用这个厚度</Button>
          </div>
          <div>
            <div className="mb-2 font-bold">网格</div>
            <div className="flex gap-2">
              {[50, 100, 200].map((grid) => (
                <Button key={grid} type="button" variant={editor.grid === grid ? "default" : "outline"} className="h-11 flex-1 font-bold data-[variant=outline]:bg-white" onClick={() => editor.setGrid(grid)}>
                  {formatMeters(grid)}
                </Button>
              ))}
            </div>
          </div>
          <Button type="button" variant="outline" className="h-12 w-full justify-between bg-white text-base" onClick={() => editor.setOrtho(!editor.ortho)}>
            <span>画墙时保持直角</span>
            <span className="font-bold">{editor.ortho ? "开" : "关"}</span>
          </Button>
          <Button type="button" variant="outline" className="h-12 w-full justify-between bg-white text-base" onClick={() => editor.setShowGhost(!editor.showGhost)}>
            <span>显示另一层淡影</span>
            <span className="font-bold">{editor.showGhost ? "开" : "关"}</span>
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="h-12 bg-white font-bold" onClick={() => { editor.requestFit(); editor.setMoreOpen(false); }}>适应画面</Button>
            <Button type="button" className="h-12 font-bold" onClick={editor.loadExample}>载入示例房子</Button>
            <Button type="button" variant="outline" className="h-12 bg-white font-bold" onClick={editor.copyActiveFloor}>复制到{other}</Button>
            <Button type="button" variant="outline" className="h-12 bg-white font-bold" onClick={editor.exportFile}>导出图纸</Button>
            <Button type="button" variant="outline" className="h-12 bg-white font-bold" onClick={() => void editor.copyShareText()}>复制给微信</Button>
            <Button type="button" variant="outline" className="h-12 bg-white font-bold" onClick={() => fileRef.current?.click()}>导入图纸</Button>
            <Button type="button" variant="outline" className="h-12 bg-white font-bold" onClick={() => void pasteProject(editor.importText, editor.showToast)}>粘贴图纸</Button>
            <Button type="button" variant="destructive" className="h-12 font-bold" onClick={editor.clearActiveFloor}>清空这一层</Button>
          </div>
          <Button type="button" variant="outline" className="h-11 w-full bg-white text-destructive" onClick={editor.clearAll}>清空整栋房子</Button>
          <p className="text-xs leading-5 text-muted-foreground">
            导出的文件可以发到家庭微信群。另一台手机打开这个网页，点「导入图纸」或「粘贴图纸」就能接着看。不需要注册。
          </p>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              editor.importText(await file.text());
            }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

async function pasteProject(importText: (text: string) => void, showToast: (text: string) => void) {
  try {
    const text = await navigator.clipboard.readText();
    if (!text.trim()) {
      showToast("剪贴板是空的。先让家人把图纸复制过来。");
      return;
    }
    importText(text);
  } catch {
    showToast("没有读到剪贴板，请改用「导入图纸」选择文件。");
  }
}
