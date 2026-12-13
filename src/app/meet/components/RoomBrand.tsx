import { Link } from "react-router";
export function RoomBrand() {
  return (
    <Link to="/meet" className="room-brand" aria-label="Orumi meetings">
      <span>Orumi</span>
    </Link>
  );
}
