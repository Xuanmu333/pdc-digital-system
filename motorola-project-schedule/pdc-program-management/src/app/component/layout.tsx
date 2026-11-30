import ComponentStandardsWorkspace from "@/components/ComponentStandardsWorkspace";

export default function ComponentLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <ComponentStandardsWorkspace />
      {children}
    </>
  );
}
