import FunctionDataWorkspace from "@/components/FunctionDataWorkspace";

export default function RfPage() {
  return <FunctionDataWorkspace moduleLabel="RF" dataSource="rf" categories={[
    { id: "rffe", label: "RFFE", sheetTitle: "RFFE" },
    { id: "data", label: "Celluar/Connectivity", sheetTitle: "RF Data" },
  ]} />;
}
