import type { QueryClient } from '@tanstack/react-query';
import { createRootRouteWithContext, Link, Outlet } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { EmptyState } from '../components/states';

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: RootLayout,
  notFoundComponent: NotFound,
});

const NAV: Array<{ to: '/' | '/users' | '/notes'; label: string; exact?: boolean }> = [
  { to: '/', label: 'Home', exact: true },
  { to: '/users', label: 'Users' },
  { to: '/notes', label: 'Notes' },
];

function NavLink({ to, exact, children }: { to: string; exact?: boolean; children: ReactNode }) {
  return (
    <Link
      to={to}
      activeOptions={{ exact: exact ?? false }}
      className="rounded-md px-2.5 py-1.5 text-sm text-slate-600 hover:bg-slate-100 hover:text-slate-900"
      activeProps={{ className: 'bg-slate-100 font-medium text-slate-900' }}
    >
      {children}
    </Link>
  );
}

function RootLayout() {
  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <nav className="mx-auto flex max-w-6xl items-center gap-4 px-6 py-3">
          <Link to="/" className="mr-4 font-semibold tracking-tight">
            Postgres FTS showcase
          </Link>
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} exact={item.exact}>
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">
        <Outlet />
      </main>
    </div>
  );
}

function NotFound() {
  return (
    <EmptyState title="Page not found">
      <Link to="/" className="text-indigo-600 hover:underline">
        Back home
      </Link>
    </EmptyState>
  );
}
