// The mobile app's store badges: Apple's and Google's own artwork
// (public/badges), unchanged, linking to the app in each store. A badge
// shows only once its store link is set in BRAND.
import { BRAND } from '@/lib/brand';

export const hasAppLinks = !!(BRAND.appStoreUrl || BRAND.playStoreUrl);

export function AppBadges({ className = '' }: { className?: string }) {
  if (!hasAppLinks) return null;
  return (
    <div className={`flex flex-wrap items-center gap-3 ${className}`}>
      {BRAND.appStoreUrl && (
        <a href={BRAND.appStoreUrl} target="_blank" rel="noopener" className="shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/badges/app-store-black.svg" alt="Download on the App Store" width={120} height={40} className="h-10 w-auto" />
        </a>
      )}
      {BRAND.playStoreUrl && (
        // Google's image has its clear space built in (the badge is 168 of its 250px height):
        // sized so the badge itself matches Apple's 40px, with the margin taking the clear space back.
        <a href={BRAND.playStoreUrl} target="_blank" rel="noopener" className="shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/badges/google-play.png" alt="Get it on Google Play" width={155} height={60} className="-my-[10px] -mx-[10px] h-[60px] w-auto" />
        </a>
      )}
    </div>
  );
}
