import {
  Award, Briefcase, Building2, ClipboardCheck, Compass, FileText, LayoutDashboard, Lightbulb, LifeBuoy, MessagesSquare, Radar, Route, Settings,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon };

export const MAIN_NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/career", label: "Career Intelligence", icon: Compass },
  { href: "/skills", label: "Skill Analysis", icon: Radar },
  { href: "/learning", label: "Learning Path", icon: Route },
  { href: "/resume", label: "Resume Analyzer", icon: FileText },
  { href: "/interview", label: "Mock Interview", icon: MessagesSquare },
  { href: "/jobs", label: "Job Recommendations", icon: Briefcase },
  { href: "/drives", label: "Placement Drives", icon: Building2 },
];

export const TOOLS_NAV: NavItem[] = [
  { href: "/assessments", label: "Assessments", icon: ClipboardCheck },
  { href: "/certificates", label: "Certificates", icon: Award },
  { href: "/ideas", label: "Ideas Lab", icon: Lightbulb },
];

export const FOOTER_NAV: NavItem[] = [
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/help", label: "Help & Support", icon: LifeBuoy },
];

export const PROTECTED_PREFIXES = [...MAIN_NAV, ...TOOLS_NAV, ...FOOTER_NAV].map((n) => n.href);
