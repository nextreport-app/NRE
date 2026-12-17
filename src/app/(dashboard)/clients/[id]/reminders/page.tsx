import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
export default async function ClientReminderPage({params}:{params:Promise<{id:string}>}) {
 const {id}=await params; const session=await auth();
 if(!session?.user?.id)notFound();
 if(!await prisma.client.findFirst({where:{id,userId:session.user.id},select:{id:true}}))notFound();
 redirect(`/reports?tab=todo&client=${encodeURIComponent(id)}`);
}
