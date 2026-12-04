import { Link } from "react-router";
import { BrandMark } from "@/app/landing/SignalArt";
export function RoomBrand() {
  return (
    <Link to="/meet" className="room-brand" aria-label="Stash Live meetings">
      <BrandMark />
      <span>Stash Live</span>
    </Link>
  );
}
