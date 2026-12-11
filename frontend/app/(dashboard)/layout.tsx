'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Sidebar from '@/components/layout/Sidebar';
import Topbar from '@/components/layout/Topbar';
import MobileBottomNav from '@/components/layout/MobileBottomNav';
import { SessionProvider } from '@/lib/providers';
import { useMe, useTenant } from '@/features/auth/hooks';
import { PushNotificationsProvider } from '@/features/notifications/components/PushNotificationsProvider';
import { NotificationUIProvider } from '@/features/notifications/components/NotificationUIProvider';
import { RealtimeNotificationsProvider } from '@/features/notifications/components/RealtimeNotificationsProvider';
import { LoadingState } from '@/components/shared';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const me = useMe();
  const tenant = useTenant(!!me.data);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (me.isError) {
      const status = (me.error as { status?: number } | undefined)?.status;
      if (status === 401) {
        router.replace('/login');
      }
    }
  }, [me.isError, me.error, router]);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
    const id = window.setTimeout(() => setSidebarOpen(false), 0);
    return () => window.clearTimeout(id);
  }, [pathname]);

  if (me.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoadingState label="Checking session…" />
      </div>
    );
  }

  if (me.isError) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoadingState label="Redirecting to login…" />
      </div>
    );
  }

  const session = me.data
    ? {
        user_id: me.data.user_id,
        tenant_id: me.data.tenant_id,
        email: me.data.email,
        full_name: me.data.full_name,
        role: me.data.role,
        avatar_url: me.data.avatar_url ?? null,
        permissions: me.data.permissions ?? [],
      }
    : null;

  return (
    <SessionProvider value={session}>
      <NotificationUIProvider>
        <div className="flex h-dvh overflow-hidden bg-[var(--background)]">
          <div className="no-print">
          <Sidebar
            tenantName={tenant.data?.name ?? 'Workspace'}
            mobileOpen={sidebarOpen}
            collapsed={sidebarCollapsed}
            onClose={() => setSidebarOpen(false)}
            onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
          />
        </div>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="no-print">
              <Topbar
                fullName={session?.full_name ?? ''}
                email={session?.email ?? ''}
                onOpenSidebar={() => setSidebarOpen(true)}
              />
            </div>
            <main
              ref={mainRef}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-28 pt-6 lg:px-8 lg:pb-6 print:overflow-visible print:p-0 print:pb-0"
            >
              {children}
            </main>
          </div>
        </div>
        <div className="no-print">
          <MobileBottomNav onOpenSidebar={() => setSidebarOpen(true)} />
        </div>
        <PushNotificationsProvider enabled={!!session} />
        <RealtimeNotificationsProvider />
      </NotificationUIProvider>
    </SessionProvider>
  );
}