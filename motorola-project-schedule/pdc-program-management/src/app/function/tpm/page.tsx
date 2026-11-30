import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth-guard";
import { isAdministrationOwner } from "@/lib/access-approval";
import TpmWorkspace from "./workspace";
export const metadata = { title: "TPM Workspace · PDC Program Management" };
export const dynamic = "force-dynamic";

export default async function TpmPage() {
  const access = await requireViewer("function-tpm");
  if (!access.ok) {
    if (access.response.status === 503) throw Error("Workspace access could not be verified.");
    redirect("/pdc-landing.html?requestPage=function-tpm");
  }
  return <TpmWorkspace key={access.session.email} account={access.session.email} canManage={access.session.canEdit} catalogOwner={isAdministrationOwner(access.session.email)} />;
}
