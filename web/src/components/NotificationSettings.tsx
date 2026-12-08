'use client';

// How a player hears about match day: for court calls, divisions starting and
// the desk's messages, a phone alert and/or an email. Saved to the account
// (save_notification_settings) as each box changes; the app shows the same.
import { useEffect, useState } from 'react';
import { getNotificationSettings, saveNotificationSettings } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import type { NotificationSettings as Settings } from '@/lib/types';
import { Card, ErrorText } from './ui';

const kinds = [
  { key: 'calls', label: 'Court calls', hint: 'Your match is ready, court changes' },
  { key: 'starts', label: 'Division starting', hint: null },
  { key: 'desk', label: 'Messages from the desk', hint: null },
] as const;
const channels = [
  { key: 'alert', label: 'Alert' },
  { key: 'email', label: 'Email' },
] as const;

export function NotificationSettings() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const { error, run } = useAction();

  useEffect(() => {
    let current = true;
    getNotificationSettings()
      .then((s) => current && setSettings(s))
      .catch(() => current && setSettings(null));
    return () => {
      current = false;
    };
  }, []);
  if (!settings) return null;

  const set = (key: keyof Settings, on: boolean) => {
    const before = settings;
    const next = { ...settings, [key]: on };
    setSettings(next);
    void run(async () => {
      try {
        setSettings(await saveNotificationSettings(next));
      } catch (e) {
        setSettings(before);
        throw e;
      }
    });
  };

  return (
    <Card className="flex flex-col gap-3 p-5">
      <h2 className="text-xl">Notifications</h2>
      <p className="text-sm text-muted">
        How you hear about match day. Alerts go to phones with the app, or with match alerts on above.
      </p>
      <table className="w-full text-left">
        <thead>
          <tr className="text-xs text-muted">
            <th className="pb-1 font-medium" />
            {channels.map((c) => (
              <th key={c.key} className="w-16 pb-1 text-center font-medium">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {kinds.map((k) => (
            <tr key={k.key} className="border-t border-border">
              <td className="py-2.5 pr-2">
                <span className="block font-medium">{k.label}</span>
                {k.hint && <span className="block text-xs text-muted">{k.hint}</span>}
              </td>
              {channels.map((c) => {
                const key = `${k.key}_${c.key}` as keyof Settings;
                const other = `${k.key}_${c.key === 'alert' ? 'email' : 'alert'}` as keyof Settings;
                // Court calls keep at least one way on.
                const locked = k.key === 'calls' && settings[key] && !settings[other];
                return (
                  <td key={c.key} className="text-center">
                    <input
                      type="checkbox"
                      aria-label={`${k.label}: ${c.label}`}
                      title={locked ? 'Keep at least one way to hear about court calls' : undefined}
                      className="h-5 w-5 accent-[var(--accent)] disabled:opacity-60"
                      checked={settings[key]}
                      disabled={locked}
                      onChange={(e) => set(key, e.target.checked)}
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}
