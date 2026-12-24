import {
  Bookmark,
  Boxes,
  BroomSparkles,
  Cable,
  Cpu,
  Eye,
  FileText,
  Globe,
  ListChecks,
  Move,
  Route,
  Search,
  Undo2,
  Wrench,
  type LucideIcon,
} from "lucide-react"
import { toolWork } from "./chatRows"

export const PHASE_ICONS: Record<string, LucideIcon> = {
  Reading: FileText,
  Looking: Eye,
  "Searching the web": Globe,
  "Finding parts": Search,
  "Editing parts": Cpu,
  Wiring: Cable,
  Grouping: Boxes,
  Tidying: BroomSparkles,
  Checking: ListChecks,
  "Placing parts": Move,
  Routing: Route,
  "Saving a version": Bookmark,
  "Going back": Undo2,
}

/** The icon for a tool's kind of work, by the tool's name; a wrench for one with no kind of its own. */
export const phaseIcon = (tool: string | undefined): LucideIcon => PHASE_ICONS[toolWork(tool)] ?? Wrench
