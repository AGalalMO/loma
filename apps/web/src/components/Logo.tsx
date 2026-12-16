/**
 * The Loma logo: `public/logo.png` is the mark with the "loma" wordmark, `public/logo-mark.png` the
 * mark alone. `app/icon.png` (the mark) is the browser-tab icon. Replace these files to rebrand.
 */
export function Logo({ height = 28, markOnly }: { height?: number; markOnly?: boolean }) {
  const [file, ratio] = markOnly ? ['/logo-mark.png', 1] : ['/logo.png', 760 / 258];
  // A plain <img>: a small static file, no resizing needed, and no client JS.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={file} alt="Loma" height={height} width={Math.round(height * ratio)} className="shrink-0" />;
}
