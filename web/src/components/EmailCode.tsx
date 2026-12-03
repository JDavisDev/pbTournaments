'use client';

// Verify an email with a 6-digit code: how players prove an email is theirs
// to register (no password needed), and how they get back to their
// registrations later. Entering the code signs them in to that email's
// account, which is made, without a password, the first time.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { auth } from '@/lib/auth';
import { Captcha } from '@/lib/captcha';
import { useAction } from '@/lib/hooks';
import { Button, ErrorText, Field, Input } from './ui';

const emailPattern = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const RESEND_SECONDS = 60;

export function EmailCode({
  email: given,
  signedInAs,
  onVerifying,
  onVerified,
  sendLabel = 'Email me a code',
}: {
  /** The email to verify, from the form around it. Left out: this asks for one. */
  email?: string;
  /** The account signed in now, if any: verifying another email switches to that one. */
  signedInAs?: string | null;
  /** Just before signing in, so the screen around it can keep what's been typed. */
  onVerifying?: () => void;
  onVerified?: () => void;
  sendLabel?: string;
}) {
  const [typed, setTyped] = useState('');
  const email = (given ?? typed).trim().toLowerCase();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [localCode, setLocalCode] = useState<string | undefined>();
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(0);
  const send = useAction();
  const verify = useAction();

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  // A code is for the email it went to: changing the email starts over.
  const sent = sentTo !== null && sentTo === email;
  const sendCode = () =>
    send.run(async () => {
      if (!emailPattern.test(email)) throw new Error('Enter a valid email address first');
      const r = await auth.sendEmailCode(email);
      setSentTo(email);
      setLocalCode(r.localCode);
      setCode('');
      setWait(RESEND_SECONDS);
    });
  const confirm = () =>
    verify.run(async () => {
      onVerifying?.();
      await auth.verifyEmailCode(sentTo!, code);
    }, onVerified);

  return (
    <div className="flex flex-col gap-3 rounded-xl bg-surface-2 p-4">
      {given === undefined && (
        <Field label="Email">
          <Input type="email" required autoComplete="email" value={typed} onChange={(e) => setTyped(e.target.value)} />
        </Field>
      )}
      {!sent ? (
        <>
          <p>
            <span className="font-medium">Confirm your email.</span>{' '}
            <span className="text-muted">We’ll email you a 6-digit code. No password needed.</span>
          </p>
          {signedInAs && signedInAs !== email && emailPattern.test(email) && (
            <p className="text-sm text-muted">
              You’re signed in as {signedInAs}. Confirming {email} signs you in as {email} instead.
            </p>
          )}
          <ErrorText>{send.error}</ErrorText>
          <Button type="button" className="self-start" disabled={send.busy || !emailPattern.test(email)} onClick={sendCode}>
            {send.busy ? 'Sending…' : sendLabel}
          </Button>
          <p className="text-sm text-muted">
            By continuing you agree to the{' '}
            <Link href="/terms" target="_blank" className="underline">
              Terms of Service
            </Link>{' '}
            and{' '}
            <Link href="/privacy" target="_blank" className="underline">
              Privacy Policy
            </Link>
            .
          </p>
        </>
      ) : (
        <>
          <p>
            We sent a code to <span className="font-medium">{sentTo}</span>. It can take a minute; check your spam folder
            too.
          </p>
          {localCode && (
            <p className="rounded-lg bg-info-soft px-3 py-2 text-sm text-info">Local test mode, so no email: your code is {localCode}.</p>
          )}
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Code">
              <Input
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={10}
                className="w-40 font-mono text-xl tracking-widest"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                onKeyDown={(e) => {
                  // Inside the registration form: Enter checks the code, not the whole form.
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  if (code.length >= 6 && !verify.busy) confirm();
                }}
              />
            </Field>
            <Button
              type="button"
              variant="primary"
              disabled={verify.busy || code.length < 6}
              onClick={confirm}
            >
              {verify.busy ? 'Checking…' : 'Confirm'}
            </Button>
          </div>
          <ErrorText>{verify.error ?? send.error}</ErrorText>
          <button
            type="button"
            className="min-h-11 self-start text-sm font-medium underline underline-offset-4 disabled:no-underline disabled:opacity-60"
            disabled={wait > 0 || send.busy}
            onClick={sendCode}
          >
            {wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
          </button>
        </>
      )}
      {/* For sending a code (and a new one); shows itself only if Cloudflare wants a click. */}
      <Captcha />
    </div>
  );
}
