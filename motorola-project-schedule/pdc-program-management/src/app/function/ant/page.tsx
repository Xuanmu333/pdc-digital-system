import FunctionDataWorkspace from "@/components/FunctionDataWorkspace";

export default function AntPage() {
  return <FunctionDataWorkspace moduleLabel="ANT" dataSource="ant" categories={[
    { id: "phone", label: "Phone", sheetTitle: "Phone" },
    { id: "earbuds", label: "Earbuds", sheetTitle: "Earbuds" },
    { id: "watch", label: "Watch", sheetTitle: "Watch", sourceUnavailable: true },
    { id: "tag", label: "Tag", sheetTitle: "Tag", sourceUnavailable: true },
  ]} />;
}
