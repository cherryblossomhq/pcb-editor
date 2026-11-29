/**
 * A grey bar standing in for a line of text or a control while it loads, the piece every skeleton here is made of. It
 * imports nothing, so the editor's skeleton (`pages/EditorSkeleton.tsx`), which the website renders without starting the
 * editor, can use it too.
 */
export function Bone({ className }: { className: string }) {
  // Round unless the caller gives its own corners: of two rounding classes in one list, the stylesheet's order wins, not
  // the list's, and `rounded-full` beat every `rounded-[6px]` (icon buttons came out as circles).
  const round = /(^|\s)rounded-/.test(className) ? "" : "rounded-full "
  return <div className={`${round}bg-chrome-2 motion-safe:animate-pulse ${className}`} />
}
