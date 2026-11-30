import FunctionDataWorkspace from "@/components/FunctionDataWorkspace";

export default function BbPage() {
  return <FunctionDataWorkspace moduleLabel="BB" dataSource="bb" categories={[
    { id: "thermal-mdu30", label: "Thermal MDU30", sheetTitle: "Thermal MDU30" },
    { id: "thermal-capacity", label: "Thermal 散热能力", sheetTitle: "Thermal 散热能力" },
    { id: "phone-charging", label: "Phone Charging", sheetTitle: "Phone Charging" },
    { id: "watch-charging", label: "Watch Charging", sheetTitle: "Watch Charging" },
    { id: "earbuds-charging", label: "Earbuds Charging", sheetTitle: "Earbus Charging" },
  ]} />;
}
