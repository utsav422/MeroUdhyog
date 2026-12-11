'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Avatar, Image, Tooltip } from '@mantine/core';
import {
  ShoppingBag,
  Users,
  Package,
  Truck,
  ChartPieSlice,
  Sparkle,
  Tag,
  MapTrifold,
  ShieldCheck,
  UserGear,
  CalendarBlank,
  Notebook,
  HandCoins,
  Stamp,
  BookBookmark,
  CheckCircle,
  Calculator,
  Scales,
  ChartLineUp,
  Buildings,
  Money,
  BookOpenText,
  UserList,
  Receipt,
  ArrowsClockwise,
  Bank,
  Archive,
  CalendarCheck,
  SlidersHorizontal,
  Files,
  X,
  CaretLeft,
  CaretRight,
} from '@phosphor-icons/react';
import { apiAssetUrl } from '@/lib/api-client';
import { useSession } from '@/lib/providers';

type NavItem = {
  href: string;
  label: string;
  icon: React.ReactNode;
  ownerOnly?: boolean;
  permission?: string;
  anyPermission?: string[];
};

type NavGroup = {
  label: string;
  items: NavItem[];
  permission?: string;
  anyPermission?: string[];
};

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Main',
    items: [
      {
        href: '/dashboard',
        label: 'Dashboard',
        icon: <ChartPieSlice size={18} weight="duotone" />,
      },
    ],
  },
 
  {
    label: 'Products',
    items: [
      { href: '/products', label: 'Products', icon: <Package size={18} weight="duotone" /> },
      { href: '/categories', label: 'Categories', icon: <Tag size={18} weight="duotone" /> },
      { href: '/products/ledger', label: 'Stock Ledger', icon: <BookBookmark size={18} weight="duotone" /> },
      { href: '/products/ledger/today', label: 'Stock as of Today', icon: <CalendarBlank size={18} weight="duotone" /> },
    ],
  },
  {
    label: 'Order Management',
    items: [
      { href: '/orders', label: 'Orders', icon: <ShoppingBag size={18} weight="duotone" /> },
      { href: '/orders/delivered', label: 'Delivered Orders', icon: <CheckCircle size={18} weight="duotone" /> },
      { href: '/deliveries', label: 'Deliveries', icon: <Truck size={18} weight="duotone" /> },
      { href: '/deliveries/portal', label: 'Delivery Map', icon: <MapTrifold size={18} weight="duotone" /> },
      { href: '/orders/calendar', label: 'Activity Calendar', icon: <CalendarBlank size={18} weight="duotone" /> },
    ],
  },
  {
    label: 'Parties',
    items: [
      { href: '/customers', label: 'Customers', icon: <Users size={18} weight="duotone" /> },
      { href: '/suppliers', label: 'Suppliers', icon: <Truck size={18} weight="duotone" /> },
      { href: '/routes', label: 'Routes', icon: <MapTrifold size={18} weight="duotone" /> },
    ],
  },
  {
    label: 'Khata & Payments',
    items: [
      { href: '/khata', label: 'Khata', icon: <Notebook size={18} weight="duotone" /> },
      { href: '/payments', label: 'Payments', icon: <HandCoins size={18} weight="duotone" /> },
    ],
  },
   {
    label: 'Analytics',
    items: [
      {
        href: '/predictions',
        label: 'Predictions',
        icon: <Sparkle size={18} weight="duotone" />,
      },
    ],
  },
  {
    label: 'Factory Management',
    items: [
      { href: '/staff', label: 'Staff', icon: <UserGear size={18} weight="duotone" /> },
      { href: '/roles', label: 'Roles', icon: <Users size={18} weight="duotone" /> },
      { href: '/documents', label: 'Documents', icon: <Files size={18} weight="duotone" /> },
      { href: '/recovery', label: 'Recovery', icon: <Archive size={18} weight="duotone" /> },
      { href: '/settings/bill-format', label: 'Bill Format', icon: <Stamp size={18} weight="duotone" />, ownerOnly: true },
    ],
  },
  {
    label: 'Accounting',
    permission: 'view_all',
    items: [
      { href: '/accounting', label: 'Overview', icon: <Calculator size={18} weight="duotone" /> },
      { href: '/accounting/day-book', label: 'Day Book', icon: <BookOpenText size={18} weight="duotone" /> },
      { href: '/accounting/add-expense', label: 'Add Expense', icon: <Receipt size={18} weight="duotone" />, permission: 'manage_transactions' },
      { href: '/accounting/journal-entry', label: 'Voucher Entry (Advanced)', icon: <Notebook size={18} weight="duotone" />, permission: 'manage_transactions' },
      { href: '/accounting/ledger', label: 'Account Ledger', icon: <BookBookmark size={18} weight="duotone" /> },
      { href: '/accounting/party-statement', label: 'Party Statement', icon: <UserList size={18} weight="duotone" /> },
      { href: '/accounting/trial-balance', label: 'Trial Balance', icon: <Scales size={18} weight="duotone" /> },
      { href: '/accounting/profit-loss', label: 'Profit & Loss', icon: <ChartLineUp size={18} weight="duotone" /> },
      { href: '/accounting/balance-sheet', label: 'Balance Sheet', icon: <Buildings size={18} weight="duotone" /> },
      { href: '/accounting/cash-flow', label: 'Cash Flow', icon: <Money size={18} weight="duotone" /> },
      { href: '/accounting/aging', label: 'Receivables Aging', icon: <CalendarBlank size={18} weight="duotone" /> },
      { href: '/accounting/tax-summary', label: 'Tax Summary', icon: <Receipt size={18} weight="duotone" /> },
      { href: '/accounting/accounts', label: 'Chart of Accounts', icon: <Files size={18} weight="duotone" />, permission: 'manage_accounting' },
      { href: '/accounting/reconciliation', label: 'Reconciliation', icon: <ArrowsClockwise size={18} weight="duotone" /> },
      { href: '/accounting/bank', label: 'Bank Reconciliation', icon: <Bank size={18} weight="duotone" /> },
      { href: '/accounting/inventory', label: 'Inventory Reconciliation', icon: <Archive size={18} weight="duotone" /> },
      { href: '/accounting/periods', label: 'Periods', icon: <CalendarCheck size={18} weight="duotone" />, anyPermission: ['manage_accounting', 'close_period'] },
      { href: '/accounting/audit-log', label: 'Audit Trail', icon: <ShieldCheck size={18} weight="duotone" />, permission: 'view_audit' },
      { href: '/accounting/settings', label: 'Accounting Settings', icon: <SlidersHorizontal size={18} weight="duotone" />, anyPermission: ['manage_accounting', 'manage_settings'] },
    ],
  },
];

export default function Sidebar({
  tenantName = 'Workspace',
  mobileOpen = false,
  collapsed = false,
  onClose,
  onToggleCollapse,
}: {
  tenantName?: string;
  mobileOpen?: boolean;
  collapsed?: boolean;
  onClose?: () => void;
  onToggleCollapse?: () => void;
}) {
  const pathname = usePathname();
  const session = useSession();
  const isDeliveryAgent = session?.role === 'delivery';
  const isOwner = session?.role === 'owner';
  const held = new Set(session?.permissions ?? []);
  const avatarSrc = apiAssetUrl(session?.avatar_url);
  const avatarInitials = (session?.full_name ?? '')
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const canSee = (permission?: string, anyPermission?: string[]) => {
    if (isOwner) return true;
    if (permission && !held.has(permission)) return false;
    if (anyPermission && !anyPermission.some((p) => held.has(p))) return false;
    return true;
  };

  const navGroups: NavGroup[] = isDeliveryAgent
    ? [
        {
          label: 'My work',
          items: [
            {
              href: '/deliveries/portal',
              label: 'My Deliveries',
              icon: <MapTrifold size={18} weight="duotone" />,
            },
          ],
        },
      ]
    : NAV_GROUPS.filter((group) => canSee(group.permission, group.anyPermission))
        .map((group) => ({
          ...group,
          items: group.items.filter(
            (item) =>
              (!item.ownerOnly || isOwner) &&
              canSee(item.permission ?? group.permission, item.anyPermission ?? group.anyPermission),
          ),
        }))
        .filter((group) => group.items.length > 0);

  const active = (item: NavItem) =>
    pathname === item.href ||
    (item.href !== '/dashboard' &&
      pathname.startsWith(item.href) &&
      !(
        item.href === '/orders' &&
        (pathname.startsWith('/orders/calendar') || pathname.startsWith('/orders/delivered'))
      ) &&
      !(item.href === '/products' && pathname.startsWith('/products/ledger')) &&
      !(item.href === '/accounting' && pathname.startsWith('/accounting/')) &&
      !(item.href === '/products/ledger' && pathname.startsWith('/products/ledger/today')) &&
      !(item.href === '/deliveries' && pathname.startsWith('/deliveries/portal')));

  return (
    <>
      <aside
        className={`hidden h-full shrink-0 flex-col overflow-hidden border-r border-zinc-200/70 bg-white transition-[width] duration-200 lg:flex ${
          collapsed ? 'w-[84px] px-2 py-4' : 'w-64 px-4 py-5'
        }`}
      >
        <SidebarInner
          tenantName={tenantName}
          avatarSrc={avatarSrc}
          avatarInitials={avatarInitials}
          navGroups={navGroups}
          isActive={active}
          collapsed={collapsed}
          onToggleCollapse={onToggleCollapse}
        />
      </aside>

      <div
        className={`fixed inset-0 z-50 lg:hidden ${mobileOpen ? '' : 'pointer-events-none'}`}
        aria-hidden={!mobileOpen}
      >
        <div
          onClick={onClose}
          className={`absolute inset-0 bg-zinc-900/40 backdrop-blur-[2px] transition-opacity duration-300 ${
            mobileOpen ? 'opacity-100' : 'opacity-0'
          }`}
        />
        <div
          className={`absolute inset-y-0 left-0 flex w-1/2 min-w-[250px] max-w-[340px] flex-col overflow-hidden border-r border-zinc-200/70 bg-white px-4 py-5 pb-10 shadow-2xl transition-transform duration-300 ease-out ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <button
            type="button"
            aria-label="Close menu"
            onClick={onClose}
            className="absolute right-3 top-4 flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 transition-colors hover:text-zinc-900"
          >
            <X size={16} />
          </button>
          <SidebarInner
            tenantName={tenantName}
            avatarSrc={avatarSrc}
            avatarInitials={avatarInitials}
            navGroups={navGroups}
            isActive={active}
            collapsed={false}
          />
        </div>
      </div>
    </>
  );
}

function SidebarInner({
  tenantName,
  avatarSrc,
  avatarInitials,
  navGroups,
  isActive,
  collapsed,
  onToggleCollapse,
}: {
  tenantName: string;
  avatarSrc?: string;
  avatarInitials: string;
  navGroups: NavGroup[];
  isActive: (item: NavItem) => boolean;
  collapsed: boolean;
  onToggleCollapse?: () => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className={`mb-4 flex shrink-0 items-center ${collapsed ? 'justify-center px-0' : 'justify-between gap-2 px-2'}`}>
        <div className={`flex items-center ${collapsed ? 'justify-center' : 'gap-2.5'}`}>
          <Image src="/logo-mark.svg" alt="Mero Udhyog" w={36} h={36} radius="xl" />
          {!collapsed && (
            <div className="leading-tight">
              <div className="text-[15px] font-bold text-zinc-900">Mero Udhyog</div>
              <div className="text-xs text-zinc-400">Tenant dashboard</div>
            </div>
          )}
        </div>
        {!collapsed && onToggleCollapse && (
          <button
            type="button"
            aria-label="Collapse sidebar"
            onClick={onToggleCollapse}
            className="hidden h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 transition-colors hover:text-zinc-900 lg:flex"
            title="Collapse sidebar"
          >
            <CaretLeft size={16} />
          </button>
        )}
      </div>

      {collapsed && onToggleCollapse && (
        <button
          type="button"
          aria-label="Expand sidebar"
          onClick={onToggleCollapse}
          className="mb-4 hidden h-8 w-full items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 transition-colors hover:text-zinc-900 lg:flex"
          title="Expand sidebar"
        >
          <CaretRight size={16} />
        </button>
      )}

      <div
        className={`mb-4 shrink-0 rounded-xl bg-zinc-50 ${
          collapsed ? 'grid justify-items-center gap-1 px-1.5 py-2' : 'flex items-center gap-2 px-3 py-2.5'
        }`}
        title={tenantName}
      >
        <Avatar src={avatarSrc} color="brand" radius="xl" size={collapsed ? 30 : 32}>
          {avatarInitials || 'U'}
        </Avatar>
        <div className={collapsed ? 'grid w-full' : 'min-w-0 flex-1 leading-tight'}>
          <div
            className={
              collapsed
                ? 'whitespace-normal break-words text-center text-[10px] font-semibold leading-tight text-zinc-800'
                : 'truncate text-sm font-semibold text-zinc-800'
            }
          >
            {tenantName}
          </div>
          {!collapsed && <div className="text-[11px] text-zinc-400">Current workspace</div>}
        </div>
      </div>

      <nav className={`flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain ${collapsed ? 'gap-4 pr-0' : 'gap-5 pr-1'}`}>
        {navGroups.map((group) => (
          <div key={group.label}>
            {!collapsed ? (
              <div className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                {group.label}
              </div>
            ) : (
              <div className="mb-2 px-1 text-center text-[9px] font-semibold uppercase tracking-wide text-zinc-300">
                •
              </div>
            )}
            <div className="flex flex-col gap-1">
              {group.items.map((item) => {
                const itemActive = isActive(item);
                const link = (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={collapsed ? item.label : undefined}
                    className={`flex items-center rounded-xl text-sm font-medium transition-colors ${
                      collapsed ? 'justify-center px-0 py-2.5' : 'gap-3 px-3 py-2'
                    } ${
                      itemActive
                        ? 'bg-brand-50 text-brand-700'
                        : 'text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900'
                    }`}
                  >
                    <span className={itemActive ? 'text-brand-600' : 'text-zinc-400'}>
                      {item.icon}
                    </span>
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                );
                return collapsed ? (
                  <Tooltip key={item.href} label={item.label} position="right" withArrow>
                    {link}
                  </Tooltip>
                ) : (
                  link
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {!collapsed && (
        <div className="mt-6 shrink-0 rounded-2xl bg-gradient-to-br from-brand-600 to-brand-800 p-4 text-white">
          <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide">
            <Sparkle size={13} weight="fill" className="text-brand-200" />
            Pro plan
          </div>
          <p className="mb-3 text-xs leading-relaxed text-brand-100">
            Unlock analytics, exports and priority support.
          </p>
          <button
            type="button"
            className="w-full rounded-lg bg-white/95 py-1.5 text-xs font-semibold text-brand-700 transition-colors hover:bg-white"
          >
            Upgrade
          </button>
        </div>
      )}
    </div>
  );
}
