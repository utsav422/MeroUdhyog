'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Avatar, Group, Indicator, Menu, SegmentedControl, Text } from '@mantine/core';
import { Archive, Bell, List, MagnifyingGlass, SignOut, UserCircle } from '@phosphor-icons/react';
import { apiAssetUrl, apiClient } from '@/lib/api-client';
import { setDateMode, useDateMode, type DateMode } from '@/lib/date-mode';
import { useRouter } from 'next/navigation';
import { useSession } from '@/lib/providers';
import { useUnreadCount } from '@/features/notifications/api';
import { NotificationsDrawer } from '@/features/notifications/components/NotificationsDrawer';
import { useNotificationUI } from '@/features/notifications/components/NotificationUIProvider';
import GlobalSearchModal from '@/features/search/components/GlobalSearchModal';

const TITLES: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/products/ledger/today': 'Stock as of Today',
  '/products/ledger': 'Stock Ledger',
  '/products': 'Products',
  '/orders/calendar': 'Activity Calendar',
  '/orders/delivered': 'Delivered Orders',
  '/orders': 'Orders',
  '/deliveries': 'Deliveries',
  '/customers': 'Customers',
  '/suppliers': 'Suppliers',
  '/payments': 'Payments',
  '/recovery': 'Recovery',
  '/staff': 'Staff',
  '/profile': 'Profile',
};

export default function Topbar({
  fullName = '',
  email = '',
  onOpenSidebar,
}: {
  fullName?: string;
  email?: string;
  onOpenSidebar?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const session = useSession();
  const dateMode = useDateMode();
  const [searchOpen, setSearchOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const { notificationsOpen, openNotifications, closeNotifications } =
    useNotificationUI();
  const { data: unread } = useUnreadCount();
  const unreadCount = unread?.count ?? 0;

  const showSearch = !!session && session.role !== 'delivery';

  useEffect(() => {
    if (!showSearch) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showSearch]);

  let title = 'Dashboard';
  for (const [prefix, label] of Object.entries(TITLES)) {
    if (pathname === prefix || pathname.startsWith(prefix)) {
      title = label;
      break;
    }
  }
  if (pathname === '/deliveries/portal' && session?.role === 'delivery') {
    title = 'My Deliveries';
  }

  const handleLogout = async () => {
    try {
      setLoggingOut(true);
      await apiClient.post('/auth/logout');
    } catch {
      // ignore errors on logout; still redirect
    } finally {
      router.push('/login');
      router.refresh();
    }
  };

  const initials = fullName
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  const avatarSrc = apiAssetUrl(session?.avatar_url);

  return (
    <header className="sticky top-0 z-30 flex shrink-0 items-center justify-between gap-4 border-b border-zinc-200/70 bg-[var(--background)]/90 px-6 py-3.5 backdrop-blur">
      <div className="flex items-center gap-3">
        {onOpenSidebar && (
          <button
            type="button"
            aria-label="Open menu"
            onClick={onOpenSidebar}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-500 transition-colors hover:text-zinc-800 lg:hidden"
          >
            <List size={20} />
          </button>
        )}
        <div>
          <Text fw={700} size="lg" className="leading-tight">
            {title}
          </Text>
          <Text size="xs" c="dimmed" className="hidden sm:block">
            Manage your factory operations
          </Text>
        </div>
      </div>

      <Group justify="flex-end" align="center" gap="md">
        {showSearch && (
          <>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="hidden items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-left transition-all hover:border-brand-300 hover:ring-4 hover:ring-brand-50 md:flex w-56"
            >
              <MagnifyingGlass size={16} className="shrink-0 text-zinc-400" />
              <span className="w-full text-sm text-zinc-400">Search…</span>
              <kbd className="shrink-0 rounded-md border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-400">
                ⌘K
              </kbd>
            </button>
            <button
              type="button"
              aria-label="Search"
              onClick={() => setSearchOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-500 transition-colors hover:text-zinc-800 md:hidden"
            >
              <MagnifyingGlass size={18} />
            </button>
            <GlobalSearchModal
              opened={searchOpen}
              onClose={() => setSearchOpen(false)}
            />
          </>
        )}

        <SegmentedControl
          size="xs"
          aria-label="Date format"
          value={dateMode}
          onChange={(value) => setDateMode(value as DateMode)}
          data={[
            { value: 'AD', label: 'AD' },
            { value: 'BS', label: 'BS' },
          ]}
        />

        <Indicator
          inline
          label={unreadCount > 99 ? '99+' : unreadCount}
          size={18}
          color="danger"
          offset={4}
          disabled={unreadCount === 0}
          styles={{
            indicator: {
              fontSize: 10,
              fontWeight: 700,
              paddingInline: 4,
              border: '2px solid var(--background)',
            },
          }}
        >
          <button
            type="button"
            aria-label="Notifications"
            onClick={openNotifications}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-500 transition-colors hover:text-zinc-800"
          >
            <Bell size={18} />
          </button>
        </Indicator>

        <NotificationsDrawer
          opened={notificationsOpen}
          onClose={closeNotifications}
        />

        <Menu shadow="md" width={220} position="bottom-end">
          <Menu.Target>
            <button type="button" className="flex items-center gap-2">
              <Avatar color="brand" radius="xl" size={36} src={avatarSrc}>
                {initials || 'U'}
              </Avatar>
            </button>
          </Menu.Target>
          <Menu.Dropdown>
            <div className="px-3 py-2">
              <Text size="sm" fw={600} className="truncate">
                {fullName || 'User'}
              </Text>
              <Text size="xs" c="dimmed" className="truncate">
                {email}
              </Text>
            </div>
            <Menu.Divider />
            <Menu.Item
              leftSection={<Archive size={16} />}
              onClick={() => router.push('/recovery')}
            >
              Recovery
            </Menu.Item>
            <Menu.Item
              leftSection={<UserCircle size={16} />}
              onClick={() => router.push('/profile')}
            >
              Profile
            </Menu.Item>
            <Menu.Item
              color="red"
              leftSection={<SignOut size={16} />}
              onClick={handleLogout}
              disabled={loggingOut}
            >
              {loggingOut ? 'Signing out…' : 'Sign out'}
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Group>
    </header>
  );
}
