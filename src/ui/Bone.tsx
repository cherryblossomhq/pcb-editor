/**
 * A grey bar standing in for a line of text or a control while it loads, the piece every skeleton here is made of. It
 * imports nothing, so the editor's skeleton (`pages/EditorSkeleton.tsx`), which the website renders without starting the
 * editor, can use it too.
 */
export function Bone({ className }: { className: string }) {
  return <div className={`rounded-full bg-chrome-2 motion-safe:animate-pulse ${className}`} />
}
