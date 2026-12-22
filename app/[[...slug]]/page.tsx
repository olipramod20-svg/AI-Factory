import { Workspace } from "@/components/workspace";
export default async function WorkspacePage({ params }: { params: Promise<{ slug?: string[] }> }) {
  const { slug = [] } = await params;
  return <Workspace path={slug} />;
}