import { LiveSession } from "@/components/LiveSession";

export default async function SessionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ live?: string }>;
}) {
  const { id } = await params;
  const { live } = await searchParams;
  return <LiveSession id={id} listen={live === "1"} />;
}
