/** The Clarity logo. Its own file so the landing page can use it without the app's icon set.
 *  Decorative: the name always sits next to it. */
export function BrandMark({ size = 28 }: { size?: number }) {
  return <img className="brand-mark" src="/logo.png" alt="" width={size} height={size} decoding="async" draggable={false} />;
}
