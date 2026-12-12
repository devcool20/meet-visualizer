import type { SVGProps } from "react";

type Props = SVGProps<SVGSVGElement> & { size?: number | string };

// All instruments share a 24-unit drawing grid and a translucent wash.
function ink(line: string, wash = "", muted = false) {
  return function InkIcon({ size = 20, ...props }: Props) {
    return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24"
      stroke="currentColor" strokeWidth={1.65} fill="none" strokeLinecap="round" strokeLinejoin="round" {...props}>
      {wash && <path d={wash} fill="currentColor" opacity=".16" stroke="none" />}
      <path d={line} />
      {muted && <path d="M3 3l18 18" strokeWidth="2.4" />}
    </svg>;
  };
}

const capsule = "M8 6a4 4 0 0 1 8 0v5a4 4 0 0 1-8 0ZM5 10a7 7 0 0 0 14 0M12 18v4m-4 0h8M8 7h2m-2 3h2";
const lens = "M5 5.5h8q3 0 3 3v7q0 3-3 3H5q-3 0-3-3v-7q0-3 3-3ZM16 10l6-3v10l-6-3M5 9h3";
export const Mic = ink(capsule,"M9 6h6v8H9Z");
export const MicOff = ink(capsule,"",true);
export const Video = ink(lens,"M3 12h13v6H3Z");
export const VideoOff = ink(lens,"",true);
export const Camera = Video, CameraOff = VideoOff;
export const PhoneOff = ink("M2 14C3 6 21 6 22 14l-1 3-5-1-.8-3.6q-3.2-1-6.4 0L8 16l-5 1Z","M2 14C3 6 21 6 22 14l-1 3-5-1-1-4H9l-1 4-5 1Z");
export const Archive = ink("M2 5q9-1 20 0v4H2ZM4 9l.6 11h14.8L20 9M9 12v2h6v-2","M4 9h16v11H4Z");
export const Layers = ink("M3 6l15-3 2 11-15 3ZM6 20l15-3M8 9l6-1m-5 4 3-.5","M3 6l15-3 2 11-15 3Z");
export const Sparkles = ink("M2 9v6m4-9v12m4-15v18m4-14v10m4-8v6m4-4v2");
export const UserPlus = ink("M3 20q0-7 7-7t7 7ZM6 7a4 4 0 1 0 8 0 4 4 0 0 0-8 0M19 6v6m-3-3h6","M3 20q0-7 7-7t7 7Z");
export const Users = ink("M2 20q1-7 7-7t7 7ZM5 7a4 4 0 1 0 8 0 4 4 0 0 0-8 0M16 4q6 3 0 7m2 3q4 1 4 6h-3");
export const Pencil = ink("M3 21l1-6L16 3q2-2 5 2l-1 2L9 19ZM5 15l4 4m5-13 4 4M3 21h17","M5 15L14 6l4 4-9 9Z");
export const PencilLine = Pencil, PencilRuler = Pencil;
export const Settings2 = ink("M3 7h3m6 0h9M3 17h10m6 0h2M6 7a3 3 0 1 0 6 0 3 3 0 0 0-6 0M13 17a3 3 0 1 0 6 0 3 3 0 0 0-6 0","M6 4h6v6H6Zm7 10h6v6h-6Z");
export const MoreVertical = ink("M4 11a1 1 0 1 0 .1 0M12 11a1 1 0 1 0 .1 0M20 11a1 1 0 1 0 .1 0");
export const MessageSquare = ink("M3 5q9-2 18 0v12H9l-5 4v-4H3ZM7 9h10M7 13h6");
export const FileText = ink("M5 2h10l5 5v15H5ZM15 2v6h5M8 12h8m-8 4h5","M5 8h15v14H5Z");
export const BookOpen = ink("M2 5q6-2 10 1 4-3 10-1v14q-6-2-10 1-4-3-10-1ZM12 6v14M5 9h3m-3 4h4","M12 6l10-1v14l-10 1Z");
export const Hand = ink("M6 12V5a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v8q0 7-6 7-4 0-7-5l-3-6q1-3 4 1Z");
