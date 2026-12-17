import RecordPage from "@/components/portal/RecordPage";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RecordPage id={Number(id)} />;
}
