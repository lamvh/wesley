import { PortalRoleProvider } from "@/lib/role-context";
import { BuildingProvider } from "@/lib/building-context";
import { PortalSidebar } from "@/components/portal/portal-sidebar";
import { PortalTopbar } from "@/components/portal/portal-topbar";
import { MobileTabBar } from "@/components/portal/mobile-tabbar";
import { AccessPending } from "@/components/portal/access-pending";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { identityFromUser } from "@/lib/portal-identity";
import { PATHNAME_HEADER } from "@/lib/db/middleware";
import { getHiddenScreens } from "@/lib/data/screen-visibility";
import {
  getCurrentUser,
  canAccessPortal,
  toPortalRole,
  isSuperAdmin,
} from "@/lib/db/current-user";

export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Middleware guarantees a signed-in user reaches here. Only assigned
  // (non-suspended) accounts see the portal; while the schema isn't applied
  // yet the lookup fails open (see getCurrentUser) so nobody is locked out.
  const me = await getCurrentUser();
  // No account behind the session cookie (e.g. demo DB reset on server
  // restart) - show AccessPending so the person can sign out and back in.
  if (!me || !canAccessPortal(me)) {
    return (
      <AccessPending
        email={me?.email ?? ""}
        suspended={me?.appUser?.status === "Suspended"}
      />
    );
  }

  const initialRole = toPortalRole(me?.appUser?.role_id);
  const identity = identityFromUser(me?.appUser ?? null, initialRole);
  // Screens an admin has switched off. Read here rather than in each nav so
  // the sidebar and the tab bar can never disagree about what is showing.
  const hiddenScreens = await getHiddenScreens();
  // Screens switched off in Settings are closed, not just unlinked - a
  // bookmark or typed URL (incl. sub-routes) must not walk past the hidden nav.
  const pathname = (await headers()).get(PATHNAME_HEADER) ?? "";
  if (hiddenScreens.some((href) => pathname === href || pathname.startsWith(`${href}/`))) {
    redirect("/portal");
  }
  const superAdmin = isSuperAdmin(me);

  return (
    <PortalRoleProvider initialRole={initialRole}>
      <BuildingProvider>
        <div className="flex min-h-screen bg-cream">
          <PortalSidebar identity={identity} hiddenScreens={hiddenScreens} isSuperAdmin={superAdmin} />
          <div className="flex min-w-0 flex-1 flex-col">
            <PortalTopbar />
            <main className="vscroll flex-1 p-[30px] max-[860px]:p-4 max-[860px]:pb-[84px]">
              {children}
            </main>
          </div>
          <MobileTabBar identity={identity} hiddenScreens={hiddenScreens} isSuperAdmin={superAdmin} />
        </div>
      </BuildingProvider>
    </PortalRoleProvider>
  );
}
