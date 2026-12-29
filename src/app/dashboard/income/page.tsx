import MoneyTabs from "@/components/expenses/MoneyTabs";
import { getSession } from "@/lib/session";
import { canSeeCompanyMoney } from "@/lib/payroll-server";
import NoAccess from "@/components/customers/NoAccess";
import ExpensesWorkspace from "@/components/expenses/ExpensesWorkspace";
import { loadLedger } from "@/lib/ledger-server";

export default async function IncomePage({ searchParams }: { searchParams?: { range?: string; from?: string; to?: string; customer?: string } }) {
  const r = await loadLedger("income", searchParams);
  if (r.denied) return <NoAccess />;
  const MONEY = canSeeCompanyMoney((await getSession()).current?.role);
  return <><MoneyTabs active="income" canMoney={MONEY} /><ExpensesWorkspace kind="income" companyId={r.companyId} actor={r.actor} rows={r.rows} needsSql={r.needsSql} range={r.range} customers={r.customers} linkReady={r.linkReady} filterCustomer={r.filterCustomer} profit={r.profit} moveTo={r.moveTo} today={r.today} /></>;
}
