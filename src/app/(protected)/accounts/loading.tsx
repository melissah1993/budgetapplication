import { ACCOUNTS_DESCRIPTION } from "@/features/accounts";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";

export default function AccountsLoading() {
  return (
    <>
      <PageHeader title="Accounts" description={ACCOUNTS_DESCRIPTION} />
      <Card padding="large" role="status" aria-live="polite">
        Loading your accounts&hellip;
      </Card>
    </>
  );
}
