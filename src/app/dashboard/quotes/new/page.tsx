import { NewDocPage } from "@/components/sales/SalesPages";

export default function Page({ searchParams }: { searchParams: { clone?: string; draft?: string; customer?: string; walkthrough?: string; trees?: string; coupon?: string; lead?: string; site?: string; staged?: string } }) {
  return <NewDocPage kind="quote" searchParams={searchParams} />;
}
