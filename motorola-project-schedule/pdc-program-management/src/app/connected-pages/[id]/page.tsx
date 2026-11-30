import ConnectedPage from "@/components/ConnectedPage";

export default async function IntegrationPage({params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  return <ConnectedPage key={id} id={id}/>;
}
