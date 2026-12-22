import { ArrowLeft as BackArrow } from "lucide-react";
import { ThemeToggle } from "../../components/Appearance";
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { MeetFrame, MeetScrim } from './MeetFrame';
import { RoomBrand } from './RoomBrand';

/** The same quiet frame for a waiting room, invalid link and ended call. */
export function MeetingNotice({ eyebrow, title, icon, children }: {
  eyebrow?: string; title: string; icon?: ReactNode; children: ReactNode;
}) {
  return <MeetFrame className="meeting-notice-flow">
    <MeetScrim />
    <header className="flow-header"><RoomBrand /><ThemeToggle/><Link to="/meet"><BackArrow /> Back to meetings</Link></header>
    <main className="meeting-notice">
      {icon ? <div className="meeting-notice-icon">{icon}</div> : null}
      {eyebrow ? <span className="flow-eyebrow">{eyebrow}</span> : null}
      <h1>{title}</h1>
      {children}
    </main>
  </MeetFrame>;
}
