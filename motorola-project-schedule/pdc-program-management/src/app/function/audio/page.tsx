import FunctionDataWorkspace from "@/components/FunctionDataWorkspace";

export default function AudioPage() {
  return <FunctionDataWorkspace moduleLabel="Audio" dataSource="audio" categories={[
    { id: "phone", label: "Phone", sheetTitle: "Phone" },
    { id: "earbuds", label: "Earbuds", sheetTitle: "Earbus" },
    { id: "watch", label: "Watch", sheetTitle: "Watch" },
    { id: "tag", label: "Tag", sheetTitle: "Tag" },
  ]} />;
}
