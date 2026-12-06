import { useState } from "react";
import { floorLabel } from "@/lib/project";
import { useEditor } from "@/state/editor-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function TopBar() {
  const editor = useEditor();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const floors = [...editor.project.floors].sort((a, b) => a.level - b.level);

  const save = () => {
    const name = draft.trim();
    if (!name) {
      editor.showToast("先写一个名字，再点保存。");
      return;
    }
    editor.saveFavorite(name);
    setDraft("");
    setRenaming(null);
    setOpen(false);
  };

  const viewingAll = editor.mode !== "3d" || editor.viewFloors === "all";

  return (
    <header className="relative border-b border-border bg-[#fbf7f1] pt-[max(0.5rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-2 pl-[max(0.75rem,env(safe-area-inset-left))]">
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <div className="relative shrink-0">
            <Button
              type="button"
              variant={open ? "default" : "outline"}
              className={`h-11 rounded-xl bg-white px-3 text-sm font-bold data-[variant=default]:bg-[#241f1b] ${open ? "relative z-40" : ""}`}
              onClick={() => setOpen((value) => !value)}
            >
              收藏
            </Button>
            {open ? (
              <button type="button" className="fixed inset-0 z-30 cursor-default" aria-label="关闭收藏" onClick={() => setOpen(false)} />
            ) : null}
            {open ? (
              <div className="absolute top-[calc(100%+0.4rem)] left-0 z-40 w-[min(19rem,calc(100vw-1.5rem))] rounded-2xl border border-border bg-white p-3 shadow-lg">
                <div className="text-sm font-bold">收藏整栋房子</div>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">写好名字再点保存。只是查看已收藏的图纸，不会新增一份。</p>
                <div className="mt-2 flex gap-2">
                  <Input
                    value={draft}
                    aria-label="收藏名称"
                    placeholder={`例如 收藏 ${editor.favorites.length + 1}`}
                    className="h-11 bg-white"
                    maxLength={24}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") save();
                    }}
                  />
                  <Button type="button" className="h-11 shrink-0 font-bold" onClick={save}>保存</Button>
                </div>
                <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
                  {editor.favorites.length === 0 ? (
                    <p className="text-xs text-muted-foreground">还没有收藏。</p>
                  ) : editor.favorites.map((item) => (
                    <div key={item.id} className="rounded-xl bg-[#f7f1e8] p-2">
                      {renaming === item.id ? (
                        <Input
                          value={renameText}
                          aria-label="修改收藏名称"
                          className="h-10 bg-white"
                          maxLength={24}
                          autoFocus
                          onChange={(event) => setRenameText(event.target.value)}
                          onBlur={() => {
                            editor.renameFavorite(item.id, renameText);
                            setRenaming(null);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") event.currentTarget.blur();
                          }}
                        />
                      ) : (
                        <div className="text-sm font-bold">{item.name}</div>
                      )}
                      <div className="mt-2 flex gap-1.5">
                        <Button type="button" className="h-9 flex-1 text-sm font-bold" onClick={() => { editor.openFavorite(item.id); setOpen(false); }}>打开</Button>
                        <Button type="button" variant="outline" className="h-9 bg-white px-2 text-sm font-bold" onClick={() => { setRenaming(item.id); setRenameText(item.name); }}>改名</Button>
                        <Button type="button" variant="outline" className="h-9 bg-white px-2 text-sm font-bold text-destructive" onClick={() => editor.deleteFavorite(item.id)}>删除</Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
          {editor.mode === "3d" ? (
            <button
              type="button"
              className="h-11 shrink-0 rounded-xl px-3 text-sm font-bold"
              style={editor.viewFloors === "all"
                ? { background: "#241f1b", color: "#ffffff" }
                : { background: "#efe8dc", color: "#8a8178" }}
              onClick={() => editor.setViewFloors("all")}
            >
              整栋
            </button>
          ) : null}
          <div className="flex h-11 min-w-0 flex-1 items-center gap-1 overflow-x-auto rounded-xl bg-[#efe8dc] p-1">
            {floors.map((floor) => {
              const active = editor.mode === "3d"
                ? editor.viewFloors === floor.level
                : floor.level === editor.project.activeFloor;
              const marked = editor.mode === "3d" && viewingAll && floor.level === editor.project.activeFloor;
              return (
                <button
                  key={floor.level}
                  type="button"
                  className="h-9 shrink-0 rounded-lg px-3 text-sm font-bold"
                  style={active
                    ? { background: "#241f1b", color: "#ffffff" }
                    : marked
                      ? { background: "#ffffff", color: "#241f1b" }
                      : { background: "transparent", color: "#8a8178" }}
                  onClick={() => {
                    editor.setFloor(floor.level);
                    if (editor.mode === "3d") editor.setViewFloors(floor.level);
                  }}
                >
                  {floorLabel(floor.level)}
                </button>
              );
            })}
          </div>
          <Button type="button" variant="outline" className="h-11 w-11 shrink-0 rounded-xl bg-white text-lg font-bold" aria-label="加一层" onClick={editor.addFloor}>＋</Button>
          {floors.length > 1 ? (
            <Button type="button" variant="outline" className="h-11 w-11 shrink-0 rounded-xl bg-white text-lg font-bold" aria-label="去掉这一层" onClick={editor.removeActiveFloor}>－</Button>
          ) : null}
        </div>
        <div className="shrink-0 text-right">
          <h1 className="text-[17px] leading-tight font-bold">村居草图</h1>
          <p className="hidden text-[11px] text-muted-foreground sm:block">自动留在这台手机</p>
        </div>
      </div>
    </header>
  );
}
