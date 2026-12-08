import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import type { TextSearchConfig } from '@pg-search/shared';
import { analyzeQuery, healthQuery } from '../api/queries';
import { useDebounced } from '../lib/useDebounced';
import { Card } from '../components/ui';

export const Route = createFileRoute('/')({
  component: HomePage,
});

function HomePage() {
  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-2xl font-semibold tracking-tight">
          Postgres full-text search showcase
        </h1>
        <p className="mt-1 text-slate-600">
          Core Postgres only: <code>tsvector</code>, <code>tsquery</code>, GIN, ranking and
          highlighting.
        </p>
      </section>
      <DatabaseCard />
      <AnalyzeCard />
    </div>
  );
}

function TitledCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <h2 className="mb-4 text-sm font-semibold tracking-wide text-slate-500 uppercase">{title}</h2>
      {children}
    </Card>
  );
}

function DatabaseCard() {
  const { data, error, isPending } = useQuery(healthQuery);

  return (
    <TitledCard title="Database">
      {isPending && <p className="text-slate-500">Connecting…</p>}
      {error && <p className="text-red-600">Could not reach the API: {error.message}</p>}
      {data && (
        <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-slate-500">Status</dt>
          <dd className="font-medium text-emerald-600">Connected</dd>
          <dt className="text-slate-500">Postgres</dt>
          <dd className="font-mono">{data.db.version}</dd>
          <dt className="text-slate-500">Database</dt>
          <dd className="font-mono">{data.db.database}</dd>
          <dt className="text-slate-500">Server time</dt>
          <dd className="font-mono">{new Date(data.db.serverTime).toLocaleString()}</dd>
        </dl>
      )}
    </TitledCard>
  );
}

function AnalyzeCard() {
  const [text, setText] = useState('The quick brown foxes were jumping over the lazy dogs');
  const [q, setQ] = useState('jumped fox -cat');
  const [config, setConfig] = useState<TextSearchConfig>('english');
  const params = { text: useDebounced(text, 300), q: useDebounced(q, 300), config };
  const { data, error, isFetching } = useQuery(analyzeQuery(params));

  return (
    <TitledCard title="Try it: what Postgres makes of your text">
      <div className="grid gap-4">
        <label className="grid gap-1 text-sm">
          <span className="text-slate-600">Text</span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={2}
            className="rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
          />
        </label>
        <div className="grid grid-cols-[1fr_auto] gap-4">
          <label className="grid gap-1 text-sm">
            <span className="text-slate-600">
              Query <span className="text-slate-400">(websearch syntax)</span>
            </span>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
            />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="text-slate-600">Config</span>
            <select
              value={config}
              onChange={(e) => setConfig(e.target.value as TextSearchConfig)}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="english">english</option>
              <option value="simple">simple</option>
            </select>
          </label>
        </div>

        {error && <p className="text-sm text-red-600">{error.message}</p>}
        {data && (
          <dl
            className={`grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm transition-opacity ${isFetching ? 'opacity-60' : ''}`}
          >
            <dt className="text-slate-500">to_tsvector</dt>
            <dd className="font-mono break-all">{data.tsvector}</dd>
            <dt className="text-slate-500">websearch_to_tsquery</dt>
            <dd className="font-mono">{data.tsquery ?? '—'}</dd>
            <dt className="text-slate-500">@@ matches</dt>
            <dd>
              {data.matches === null ? (
                '—'
              ) : data.matches ? (
                <span className="font-medium text-emerald-600">true</span>
              ) : (
                <span className="font-medium text-rose-600">false</span>
              )}
            </dd>
          </dl>
        )}
      </div>
    </TitledCard>
  );
}
