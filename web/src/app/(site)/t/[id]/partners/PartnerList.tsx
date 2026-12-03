'use client';

// The partner list: players looking for a doubles partner, by division.
// Nobody's email or phone is shown. "Ask to partner" emails the poster the
// asker's details (asking needs an account, so the email is one they've
// proved is theirs); the two then register naming each other, and the team
// forms. ?post=<token> (the link in the poster's emails) opens their own post
// to take it down; ?event= opens on one division.
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { use, useState } from 'react';
import { DivisionGroups } from '@/components/DivisionGroups';
import { EmailCode } from '@/components/EmailCode';
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Modal, PageTitle, Select, Spinner, Textarea } from '@/components/ui';
import {
  askPartner,
  getEvents,
  getPartnerList,
  getPartnerPost,
  getTournament,
  postPartnerListing,
  removePartnerPost,
  staffRemovePartnerPost,
} from '@/lib/api';
import { describeDivision } from '@/lib/eligibility';
import { registrationOpen } from '@/lib/format';
import { useAction, useLoad, useSession, useStaffAccess } from '@/lib/hooks';
import { useProfile } from '@/lib/profile';
import type { PartnerPost, TournamentEvent } from '@/lib/types';

const emailPattern = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Doubles divisions still taking partners: not started. */
const openDivisions = (events: TournamentEvent[]) => events.filter((e) => e.kind === 'doubles' && !e.started_at);

const ratingText = (r: number | null) => (r === null ? null : String(Number(r)));

export function PartnerList({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const searchParams = useSearchParams();
  const token = searchParams.get('post');
  const linkedEvent = searchParams.get('event');
  const staff = useStaffAccess(id);
  const data = useLoad(async () => {
    const [tournament, events, posts] = await Promise.all([getTournament(id), getEvents(id), getPartnerList(id)]);
    return { tournament, events, posts };
  }, [id]);
  const [posting, setPosting] = useState(false);
  const [posted, setPosted] = useState(false);
  const [asking, setAsking] = useState<PartnerPost | null>(null);
  const [asked, setAsked] = useState<Set<string>>(new Set());
  const remove = useAction();

  if (data.error) return <Empty>{data.error}</Empty>;
  if (!data.data) return <Spinner />;
  const { tournament: t, events, posts } = data.data;
  const divisions = openDivisions(events);
  const open = registrationOpen(t) && !t.archived_at;
  const shown = linkedEvent && divisions.some((e) => e.id === linkedEvent) ? divisions.filter((e) => e.id === linkedEvent) : divisions;

  return (
    <div className="flex flex-col gap-6">
      <PageTitle
        title="Find a partner"
        subtitle={
          <p className="max-w-2xl">
            Players looking for a doubles partner. Ask someone to partner and we email them your details. Nobody’s email or
            phone is shown here.
          </p>
        }
        actions={
          open && divisions.length > 0 ? (
            <Button variant="primary" onClick={() => setPosting(true)}>
              Add me to the list
            </Button>
          ) : undefined
        }
      />

      {token && <MyPost token={token} onRemoved={data.reload} />}

      {posted && (
        <p className="rounded-lg bg-live-soft px-3 py-2 text-live">
          You’re on the list. We emailed you a link to take yourself off it when you find a partner.
        </p>
      )}

      {!open ? (
        <Empty>The partner list is open while registration is.</Empty>
      ) : divisions.length === 0 ? (
        <Empty>No doubles divisions are taking partners right now.</Empty>
      ) : (
        <>
          {shown.length < divisions.length && (
            <Link href={`/t/${id}/partners`} className="self-start font-medium underline underline-offset-4">
              See every division
            </Link>
          )}
          <DivisionGroups events={shown}>
            {(group, headed) =>
              group.map((e) => {
                const here = posts.filter((p) => p.event_id === e.id);
                return (
                  <Card key={e.id} className="flex flex-col gap-3 p-5">
                    <div>
                      <h3 className="text-2xl">{e.name}</h3>
                      <p className="text-sm text-muted">{describeDivision(e, { withType: !headed })}</p>
                    </div>
                    {here.length === 0 ? (
                      <p className="text-muted">No one is looking yet.</p>
                    ) : (
                      <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
                        {here.map((p) => (
                          <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-3">
                            <div className="min-w-0">
                              <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">
                                {p.first_name} {p.last_initial}.
                                {ratingText(p.rating) && <span className="tnum font-normal text-muted">{ratingText(p.rating)}</span>}
                                {p.gender && <Badge>{p.gender === 'female' ? 'Woman' : 'Man'}</Badge>}
                                {p.registered && <Badge tone="live">Registered</Badge>}
                              </p>
                              {p.note && <p className="text-muted">{p.note}</p>}
                            </div>
                            <div className="flex shrink-0 gap-2">
                              {asked.has(p.id) ? (
                                <Badge tone="live">Asked</Badge>
                              ) : (
                                <Button size="sm" onClick={() => setAsking(p)}>
                                  Ask to partner
                                </Button>
                              )}
                              {staff.data && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="text-late"
                                  disabled={remove.busy}
                                  onClick={() => remove.run(() => staffRemovePartnerPost(p.id), data.reload)}
                                >
                                  Remove
                                </Button>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>
                );
              })
            }
          </DivisionGroups>
          <ErrorText>{remove.error}</ErrorText>
          <p className="text-muted">
            Found a partner? You each register and name the other as your partner, and your team is set.{' '}
            <Link href={`/t/${id}/register${linkedEvent ? `?event=${linkedEvent}` : ''}`} className="font-medium text-text underline underline-offset-4">
              Register
            </Link>
          </p>
        </>
      )}

      <Modal open={posting} onClose={() => setPosting(false)} title="Add me to the list">
        <PostForm
          divisions={divisions}
          initialEvent={linkedEvent}
          onDone={() => {
            setPosting(false);
            setPosted(true);
            data.reload();
          }}
        />
      </Modal>
      <Modal open={asking !== null} onClose={() => setAsking(null)} title={asking ? `Ask ${asking.first_name} to partner` : 'Ask to partner'}>
        {asking && (
          <AskForm
            post={asking}
            onDone={() => {
              setAsked((s) => new Set(s).add(asking.id));
              data.reload();
            }}
          />
        )}
      </Modal>
    </div>
  );
}

function PostForm({ divisions, initialEvent, onDone }: { divisions: TournamentEvent[]; initialEvent: string | null; onDone: () => void }) {
  const profile = useProfile();
  const submit = useAction();
  const [eventId, setEventId] = useState(
    initialEvent && divisions.some((e) => e.id === initialEvent) ? initialEvent : divisions.length === 1 ? divisions[0].id : '',
  );
  // The signed-in player's details, once their profile has loaded.
  const [form, setForm] = useState<{ first_name: string; last_name: string; email: string; gender: string; rating: string; note: string } | null>(
    null,
  );
  if (profile === undefined) return <Spinner />;
  const f = form ?? {
    first_name: profile?.first_name ?? '',
    last_name: profile?.last_name ?? '',
    email: profile?.email ?? '',
    gender: profile?.gender ?? '',
    rating: profile?.dupr_doubles || profile?.self_rating || '',
    note: '',
  };
  const set = (field: keyof typeof f, value: string) => setForm({ ...f, [field]: value });
  const division = divisions.find((e) => e.id === eventId);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        submit.run(async () => {
          if (!eventId) throw new Error('Choose a division');
          if (!emailPattern.test(f.email.trim())) throw new Error('Enter a valid email address');
          await postPartnerListing(eventId, { ...f, gender: f.gender || null });
        }, onDone);
      }}
    >
      <Field label="Division">
        <Select required value={eventId} onChange={(e) => setEventId(e.target.value)}>
          <option value="">Choose…</option>
          {divisions.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="First name">
          <Input required autoComplete="given-name" maxLength={60} value={f.first_name} onChange={(e) => set('first_name', e.target.value)} />
        </Field>
        <Field label="Last name" hint="Only the first letter is shown">
          <Input required autoComplete="family-name" maxLength={60} value={f.last_name} onChange={(e) => set('last_name', e.target.value)} />
        </Field>
      </div>
      <Field label="Email" hint="Not shown. We email you when someone asks to partner.">
        <Input type="email" required autoComplete="email" value={f.email} onChange={(e) => set('email', e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Rating" hint="DUPR or self-rating">
          <Input
            type="number"
            step="0.01"
            min="1"
            max="8"
            inputMode="decimal"
            value={f.rating}
            onChange={(e) => set('rating', e.target.value)}
          />
        </Field>
        {division?.gender === 'mixed' && (
          <Field label="Gender" hint="For mixed doubles">
            <Select required value={f.gender} onChange={(e) => set('gender', e.target.value)}>
              <option value="">Choose…</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </Select>
          </Field>
        )}
      </div>
      <Field label="A note (optional)" hint="Like when you’re free or how you play. Shown on the list.">
        <Textarea rows={2} maxLength={200} value={f.note} onChange={(e) => set('note', e.target.value)} />
      </Field>
      <ErrorText>{submit.error}</ErrorText>
      <Button variant="primary" type="submit" className="h-14" disabled={submit.busy}>
        {submit.busy ? 'Adding…' : 'Add me to the list'}
      </Button>
    </form>
  );
}

function AskForm({ post, onDone }: { post: PartnerPost; onDone: () => void }) {
  const session = useSession();
  const profile = useProfile();
  const submit = useAction();
  const [sent, setSent] = useState(false);
  const [form, setForm] = useState<{ name: string; email: string; phone: string; rating: string; message: string } | null>(null);
  if (session === undefined || profile === undefined) return <Spinner />;
  if (!session) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-muted">
          First, confirm your email. We send it to {post.first_name} so they know it’s really you. No password needed.
        </p>
        <EmailCode sendLabel="Email me a code" />
      </div>
    );
  }
  // The server uses the account's email. A demo guest has none and types one (practice tournaments only).
  const accountEmail = session.email;
  const f = form ?? {
    name: [profile?.first_name, profile?.last_name].filter(Boolean).join(' '),
    email: '',
    phone: profile?.phone ?? '',
    rating: profile?.dupr_doubles || profile?.self_rating || '',
    message: '',
  };
  const set = (field: keyof typeof f, value: string) => setForm({ ...f, [field]: value });

  if (sent) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-lg font-semibold text-live">We emailed {post.first_name} your details.</p>
        <p className="text-muted">
          They’ll reach you by email{f.phone.trim() ? ' or phone' : ''}. If you team up, you each name the other as your
          partner when you register
          {post.registered ? ` (${post.first_name} has registered already and adds you from their registration page)` : ''},
          and your team is set.
        </p>
      </div>
    );
  }
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        submit.run(
          () => askPartner(post.id, accountEmail ? { ...f, email: '' } : f),
          () => {
            setSent(true);
            onDone();
          },
        );
      }}
    >
      <p className="text-muted">
        {post.first_name} gets an email with your name, rating, how to reach you and your message, and gets back to you.
      </p>
      {accountEmail && (
        <p>
          <span className="text-muted">Your email, from your account:</span> <span className="font-medium">{accountEmail}</span>
        </p>
      )}
      <Field label="Your name">
        <Input required autoComplete="name" maxLength={80} value={f.name} onChange={(e) => set('name', e.target.value)} />
      </Field>
      {!accountEmail && (
        <Field label="Your email">
          <Input type="email" required autoComplete="email" value={f.email} onChange={(e) => set('email', e.target.value)} />
        </Field>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Phone (optional)">
          <Input type="tel" autoComplete="tel" maxLength={30} value={f.phone} onChange={(e) => set('phone', e.target.value)} />
        </Field>
        <Field label="Your rating (optional)">
          <Input inputMode="decimal" maxLength={10} value={f.rating} onChange={(e) => set('rating', e.target.value)} />
        </Field>
      </div>
      <Field label="Message (optional)">
        <Textarea rows={3} maxLength={500} value={f.message} onChange={(e) => set('message', e.target.value)} />
      </Field>
      <ErrorText>{submit.error}</ErrorText>
      <Button variant="primary" type="submit" className="h-14" disabled={submit.busy}>
        {submit.busy ? 'Sending…' : `Send to ${post.first_name}`}
      </Button>
    </form>
  );
}

/** The poster's own post, from the link in their email: take it down. */
function MyPost({ token, onRemoved }: { token: string; onRemoved: () => void }) {
  const post = useLoad(() => getPartnerPost(token), [token]);
  const remove = useAction();
  if (post.error) return null;
  if (post.data === undefined) return <Spinner />;
  if (post.data === null) return <p className="rounded-lg bg-surface-2 px-3 py-2 text-muted">That link doesn’t match a post.</p>;
  const p = post.data;
  return (
    <Card className="flex flex-col gap-2 p-5">
      <p className="text-sm text-muted">Your post · {p.event_name}</p>
      <p className="text-xl font-semibold">
        {p.first_name} {p.last_name}
      </p>
      {p.note && <p className="text-muted">{p.note}</p>}
      {p.removed ? (
        <p className="font-medium">You’re off the list.</p>
      ) : !p.live ? (
        <p className="font-medium">You’re not on the list any more: you have a partner, or the division isn’t taking partners now.</p>
      ) : (
        <>
          <p>
            {p.asks === 0 ? 'No one has asked yet.' : `${p.asks} ${p.asks === 1 ? 'person has' : 'people have'} asked to partner with you.`}
          </p>
          <ErrorText>{remove.error}</ErrorText>
          <Button variant="danger" className="self-start" disabled={remove.busy} onClick={() => remove.run(() => removePartnerPost(token), () => (post.reload(), onRemoved()))}>
            {remove.busy ? 'Removing…' : 'Take me off the list'}
          </Button>
        </>
      )}
    </Card>
  );
}
