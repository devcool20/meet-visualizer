import { Link } from "react-router";
import { Elephant } from "@/app/components/Elephant";
export function RoomBrand() {
  return (
    <Link to="/meet" className="room-brand" aria-label="Stash Live meetings">
      <Elephant/>
      <span>Stash Live</span>
    </Link>
  );
}
