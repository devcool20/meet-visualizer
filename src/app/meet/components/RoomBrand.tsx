import { Link } from "react-router";
export function RoomBrand() {
  return (
    <Link to="/meet" className="room-brand" aria-label="Stash Live meetings">
      <span>Stash Live</span>
    </Link>
  );
}
