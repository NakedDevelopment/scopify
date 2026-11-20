import { Archive, Briefcase, Calendar, Inbox, LayoutGrid, Users } from "lucide-react";

const MAP = {
  overview: LayoutGrid,
  inbox: Inbox,
  consult: Calendar,
  clients: Users,
  practice: Briefcase,
  archive: Archive,
} as const;

export function NavIcon({ id }: { id: keyof typeof MAP }) {
  const Icon = MAP[id];
  return <Icon width={18} height={18} strokeWidth={1.9} aria-hidden />;
}