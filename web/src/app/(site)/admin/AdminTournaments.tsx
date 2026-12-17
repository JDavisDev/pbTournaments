'use client';

// Platform admins (private.platform_admins): every tournament on the site,
// searchable. Any tournament can be archived (hidden, kept whole, restorable);
// only an abandoned one can be deleted (archive_tournaments migration).
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ConnectNotice } from '@/components/ConnectNotice';
import { Badge, Button, Empty, ErrorText, Input, Modal, Spinner } from '@/components/ui';
import { adminArchiveTournament, adminDeleteTournament, getAdminTournaments, isPlatformAdmin } from '@/lib/api';
import { isBackendConfigured } from '@/lib/config';
import { formatDate, formatMoney, tournamentStatusText, tournamentStatusTone } from '@/lib/format';
import { useAction, useLoad, useSession } from '@/lib/hooks';
import type { AdminTournament } from '@/lib/types';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function changedAgo(iso: string) {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
}

export function AdminTournaments() {
  const session = useSession();
  const admin = useLoad(() => (session ? isPlatformAdmin() : Promise.resolve(false)), [session?.id]);
  if (!isBackendConfigured) return <ConnectNotice />;
  if (session === undefined || (session && admin.data === undefined && !admin.error)) return <Spinner />;
  if (!session) {
    return (
      <Empty>
        <Link href="/profile?mode=login&next=/admin" className="font-medium text-text underline">
          Log in
        </Link>{' '}
        with a platform admin account.
      </Empty>
    );
  }
  if (admin.error) return <Empty>{admin.error}</Empty>;
  if (!admin.data) return <Empty>This page is for HyperTournaments’ platform admins.</Empty>;
  return <TournamentSearch />;
}

function TournamentSearch() {
  const [typed, setTyped] = useState('');
  // Searches once typing pauses.
  const [query, setQuery] = useState('');
  useEffect(() => {
    const wait = setTimeout(() => setQuery(typed.trim()), 300);
    return () => clearTimeout(wait);
  }, [typed]);
  // The archive: newest archived first, to look over and delete from.
  const [archiveOnly, setArchiveOnly] = useState(false);
  const list = useLoad(() => getAdminTournaments(query, archiveOnly || null), [query, archiveOnly]);
  const [removing, setRemoving] = useState<AdminTournament | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const restore = useAction();

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          type="search"
          data-shortcut-search
          aria-label="Search tournaments"
          placeholder="Name, organization, owner’s email, or paste a tournament link"
          className="min-w-0 flex-1 basis-72"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
        <div className="flex gap-1 rounded-full bg-surface-2 p-1" role="radiogroup" aria-label="Show">
          {(
            [
              [false, 'All'],
              [true, 'Archived'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={label}
              role="radio"
              aria-checked={archiveOnly === value}
              onClick={() => (setDone(null), setArchiveOnly(value))}
              className={`h-10 rounded-full px-4 text-sm font-semibold ${archiveOnly === value ? 'bg-accent text-accent-text' : 'text-muted hover:text-text'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {done && (
        <p role="status" className="rounded-lg bg-live-soft px-3 py-2 text-live">
          {done}
        </p>
      )}
      <ErrorText>{restore.error}</ErrorText>
      {list.error ? (
        <ErrorText>{list.error}</ErrorText>
      ) : !list.data ? (
        <Spinner />
      ) : list.data.length === 0 ? (
        <Empty>{query ? 'No tournaments match.' : archiveOnly ? 'Nothing is archived.' : 'No tournaments yet.'}</Empty>
      ) : (
        <>
          <p className="text-sm text-muted">
            {list.data.length === 100
              ? 'The newest 100. Search to narrow it down.'
              : `${plural(list.data.length, archiveOnly ? 'archived tournament' : 'tournament')}, ${archiveOnly ? 'newest archived' : 'newest'} first.`}
          </p>
          <ul className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-surface">
            {list.data.map((t) => (
              <li key={t.id} className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${t.archived_at ? 'bg-surface-2' : ''}`}>
                <div className="min-w-0 flex-1">
                  <Link href={`/t/${t.id}`} className="font-semibold break-words hover:underline">
                    {t.name}
                  </Link>
                  <p className="text-sm break-words text-muted">
                    {[t.organization_name ?? 'No organization', t.owner_email ?? 'owner unknown', formatDate(t.starts_on)].join(' · ')}
                  </p>
                  <p className="text-sm text-muted">
                    {plural(t.teams, 'team')} · {plural(t.registrations, 'registration')}
                    {t.paid_registrations > 0 && ` · ${t.paid_registrations} paid (${formatMoney(t.paid_cents)})`} · changed{' '}
                    {changedAgo(t.last_activity_at)}
                  </p>
                  {t.archived_at && (
                    <p className="text-sm text-muted">
                      Archived {new Date(t.archived_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                      {t.archived_by && ` by ${t.archived_by}`}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {t.is_demo && <Badge>Practice</Badge>}
                  {t.simple && <Badge>Basic</Badge>}
                  <Badge tone={tournamentStatusTone[t.status]}>{tournamentStatusText[t.status]}</Badge>
                  {t.archived_at ? (
                    <>
                      <Badge>Archived</Badge>
                      <Button
                        size="sm"
                        disabled={restore.busy}
                        onClick={() =>
                          confirm(`Restore ${t.name}? It goes back to how it was before it was archived, visible to the public.`) &&
                          (setDone(null),
                          restore.run(
                            () => adminArchiveTournament(t.id, false),
                            () => (setDone(`Restored ${t.name}.`), list.reload()),
                          ))
                        }
                      >
                        Restore
                      </Button>
                      {!t.delete_problem && (
                        <Button size="sm" variant="danger" onClick={() => (setDone(null), setRemoving(t))}>
                          Delete…
                        </Button>
                      )}
                    </>
                  ) : (
                    <Button size="sm" onClick={() => (setDone(null), setRemoving(t))}>
                      Archive or delete…
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {removing && (
        <RemoveDialog
          key={removing.id}
          tournament={removing}
          onClose={() => setRemoving(null)}
          onDone={(message) => {
            setDone(message);
            setRemoving(null);
            list.reload();
          }}
        />
      )}
    </div>
  );
}

/**
 * Archive (any tournament) or delete: an abandoned one, or one in the archive
 * with nothing on record. An archived one only offers the delete.
 */
function RemoveDialog({ tournament: t, onClose, onDone }: { tournament: AdminTournament; onClose: () => void; onDone: (message: string) => void }) {
  const archive = useAction();
  const remove = useAction();
  const [typed, setTyped] = useState('');
  const busy = archive.busy || remove.busy;
  const matches = typed.trim() === t.name.trim();
  const archived = !!t.archived_at;
  return (
    <Modal open onClose={() => !busy && onClose()} title={archived ? `Delete ${t.name}?` : t.name}>
      <div className="flex flex-col gap-4">
        <ul className="list-disc pl-5 text-sm text-muted">
          <li>
            {t.organization_name ?? 'No organization'} · {t.owner_email ?? 'owner unknown'}
          </li>
          <li>
            {tournamentStatusText[t.status]} · {formatDate(t.starts_on)} · {plural(t.teams, 'team')} · {plural(t.registrations, 'registration')}
            {t.paid_registrations > 0 && ` · ${t.paid_registrations} paid (${formatMoney(t.paid_cents)})`}
          </li>
          <li>Last changed {changedAgo(t.last_activity_at)}</li>
        </ul>

        {!archived && (
          <section className="flex flex-col items-start gap-2">
            <h3 className="text-xl">Archive</h3>
            <p className="text-sm">
              Hidden from players and the public (its link says it’s archived), and closed to registration and play. Everything is kept:
              divisions, results, registrations, payments and the books. Its directors still see it, for their records and refunds. You can
              restore it any time.
            </p>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => archive.run(() => adminArchiveTournament(t.id, true), () => onDone(`Archived ${t.name}.`))}
            >
              {archive.busy ? 'Archiving…' : 'Archive'}
            </Button>
            <ErrorText>{archive.error}</ErrorText>
          </section>
        )}

        <section className={`flex flex-col gap-2 ${archived ? '' : 'border-t border-border pt-4'}`}>
          {!archived && <h3 className="text-xl">Delete</h3>}
          {t.delete_problem ? (
            <p className="text-sm text-muted">
              Can’t be deleted: {t.delete_problem}.{' '}
              {archived
                ? 'It stays archived, for the records.'
                : t.delete_problem.includes('payments')
                  ? 'Archive it instead: it’s kept for the records.'
                  : 'Archive it, and you can delete it from the archive whenever you choose.'}
            </p>
          ) : (
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (matches) remove.run(() => adminDeleteTournament(t.id, typed), () => onDone(`Deleted ${t.name}.`));
              }}
            >
              <p className="text-sm">
                {archived
                  ? 'The tournament and everything in it (divisions, teams, matches and results) are deleted for good. No registrations or payments are on record.'
                  : 'Abandoned: it never started, its date has passed, and nothing is on record. The nightly clean-up deletes it anyway; this removes it for good now.'}
              </p>
              <label className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">
                  Type <b className="select-all">{t.name.trim()}</b> to delete it
                </span>
                <Input autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
              </label>
              <Button type="submit" variant="danger" className="self-start" disabled={busy || !matches}>
                {remove.busy ? 'Deleting…' : 'Delete for good'}
              </Button>
              <ErrorText>{remove.error}</ErrorText>
            </form>
          )}
        </section>

        <Button variant="ghost" className="self-start" disabled={busy} onClick={onClose}>
          Close
        </Button>
      </div>
    </Modal>
  );
}
