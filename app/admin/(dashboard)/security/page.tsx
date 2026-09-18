import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/guard";
import { recentAudit } from "@/lib/auth/audit";
import { listSessions } from "@/lib/auth/session";
import { SectionHeading } from "@/components/ui/Primitives";
import { PasswordForm } from "./PasswordForm";
import { TwoFactorPanel } from "./TwoFactorPanel";
import { SessionList } from "./SessionList";
import { AuditLog } from "./AuditLog";

export const metadata: Metadata = { title: "Security" };

export default async function SecurityPage() {
  const auth = await requireAdmin();
  const sessions = await listSessions(auth.user.id);
  const audit = await recentAudit(60);

  return (
    <>
      <SectionHeading
        title="Security"
        description="This account is the only way to change anything here, so it is worth locking down properly."
      />

      <div className="flex flex-col gap-10 max-w-2xl">
        <TwoFactorPanel
          enabled={auth.user.totpEnabled}
          recoveryCodesLeft={auth.user.recoveryCodes?.length ?? 0}
        />
        <hr className="border-hairline" />
        <PasswordForm />
        <hr className="border-hairline" />
        <SessionList sessions={sessions} currentSessionId={auth.sessionId} />
        <hr className="border-hairline" />
        <AuditLog entries={audit} />
      </div>
    </>
  );
}
