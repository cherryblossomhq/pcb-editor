import { Check, Monitor, Moon, Settings, Sun, UserPlus } from "lucide-react"
import { useRef, useState, type ReactNode } from "react"
import { useTheme, type ThemePref } from "../store/themeStore"
import { IconButton, useDismiss } from "../ui/controls"

const THEMES: { pref: ThemePref; name: string; icon: ReactNode }[] = [
  { pref: "system", name: "System", icon: <Monitor size={15} /> },
  { pref: "light", name: "Light", icon: <Sun size={15} /> },
  { pref: "dark", name: "Dark", icon: <Moon size={15} /> },
]

const ROW = "flex h-8 w-full items-center gap-2.5 rounded-[7px] px-2.5 text-left text-[13px] text-ink hover:bg-chrome"

/**
 * The gear at the top bar's right: Share (where the host shares projects and `onShare` is given)
 * and the theme, System, Light or Dark.
 */
export function SettingsMenu({ onShare }: { onShare?: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(ref, open, () => setOpen(false))
  const pref = useTheme((s) => s.pref)
  const setPref = useTheme((s) => s.setPref)
  return (
    <div ref={ref} className="relative">
      <IconButton label="Settings" aria-haspopup="menu" aria-expanded={open} className={open ? "bg-chrome-2 text-ink" : ""} onClick={() => setOpen(!open)}>
        <Settings size={17} />
      </IconButton>
      {open && (
        <div role="menu" aria-label="Settings" className="absolute right-0 top-10 z-30 w-[200px] origin-top-right animate-pop-in rounded-[10px] border border-line bg-surface p-1 shadow-menu">
          {onShare && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false)
                  onShare()
                }}
                className={ROW}
              >
                <span className="text-ink-2">
                  <UserPlus size={15} />
                </span>
                <span className="flex-1">Share</span>
              </button>
              <div role="separator" className="mx-1 my-1 h-px bg-line" />
            </>
          )}
          <div role="group" aria-label="Theme">
            <div aria-hidden className="px-2.5 pb-1 pt-1.5 text-[11px] font-[650] text-ink-3">
              Theme
            </div>
            {THEMES.map((t) => (
              <button key={t.pref} type="button" role="menuitemradio" aria-checked={pref === t.pref} onClick={() => setPref(t.pref)} className={ROW}>
                <span className="text-ink-2">{t.icon}</span>
                <span className="flex-1">{t.name}</span>
                <Check size={14} className={`shrink-0 text-ink ${pref === t.pref ? "" : "invisible"}`} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
