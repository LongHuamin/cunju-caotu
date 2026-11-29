import { AppShell } from "@/components/AppShell";
import { EditorProvider } from "@/state/EditorProvider";

export default function App() {
  return (
    <EditorProvider>
      <AppShell />
    </EditorProvider>
  );
}
