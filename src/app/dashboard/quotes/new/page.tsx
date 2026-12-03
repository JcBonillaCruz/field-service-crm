import { NewDocPage } from "@/components/sales/SalesPages";

export default function Page({ searchParams }: { searchParams: { clone?: string; customer?: string; walkthrough?: string } }) {
  return <NewDocPage kind="quote" searchParams={searchParams} />;
}
