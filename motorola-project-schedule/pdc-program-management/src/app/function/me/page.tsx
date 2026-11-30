import FunctionDataWorkspace from "@/components/FunctionDataWorkspace";

export default function MePage() {
  return <FunctionDataWorkspace moduleLabel="ME" dataSource="me" categories={[
    { id: "phone", label: "Phone", sheetTitle: "Phone" },
    { id: "watch", label: "Watch", sheetTitle: "Watch" },
  ]} />;
}
