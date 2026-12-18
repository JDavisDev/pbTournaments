import { AppDuprLogin } from './AppDuprLogin';

export const metadata = { title: 'Connect DUPR' };

/** The mobile app's DUPR login: opened in the app's web view, which saves the connection. */
export default function AppDuprPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <AppDuprLogin />
    </div>
  );
}
