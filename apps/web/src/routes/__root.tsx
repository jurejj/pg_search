import type { QueryClient } from '@tanstack/react-query';
import { createRootRouteWithContext, Link, Outlet } from '@tanstack/react-router';

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: RootLayout,
  notFoundComponent: () => (
    <div className="py-16 text-center">
      <p className="text-lg font-medium">Page not found</p>
      <Link to="/" className="mt-2 inline-block text-indigo-600 hover:underline">
        Back home
      </Link>
    </div>
  ),
});

function RootLayout() {
  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <nav className="mx-auto flex max-w-4xl items-center gap-6 px-6 py-4">
          <Link to="/" className="font-semibold tracking-tight">
            Postgres FTS showcase
          </Link>
          <Link
            to="/"
            className="text-sm text-slate-600 hover:text-slate-900"
            activeProps={{ className: 'text-slate-900 font-medium' }}
          >
            Home
          </Link>
        </nav>
      </header>
      <main className="mx-auto max-w-4xl px-6 py-8">
        <Outlet />
      </main>
    </div>
  );
}
