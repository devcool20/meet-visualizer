import { useEffect, useState } from "react";
import { Moon, Sun, Monitor } from "lucide-react";

type Theme = "system" | "light" | "dark";
const key = "stash.theme";
function preference(): Theme {
  try {
    const value = localStorage.getItem(key);
    if (value === "light" || value === "dark") return value;
  } catch { /* Storage can be disabled in embedded contexts. */ }
  return "system";
}
export function Appearance() {
  useEffect(() => {
    const system = matchMedia("(prefers-color-scheme: dark)");
    const update = () => {
      const theme = preference();
      const dark = theme === "dark" || (theme === "system" && system.matches);
      document.documentElement.classList.toggle("dark",dark);
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content",dark?"#101114":"#f5f6f8");
    };
    update();
    system.addEventListener("change",update);
    window.addEventListener("storage",update);
    window.addEventListener("appearance",update);
    return () => {
      system.removeEventListener("change",update);
      window.removeEventListener("storage",update);
      window.removeEventListener("appearance",update);
    };
  },[]);
  return null;
}
export function ThemeToggle() {
  const [theme, setTheme] = useState(preference);
  useEffect(()=>{
    const sync = () => setTheme(preference());
    window.addEventListener("storage",sync);
    window.addEventListener("appearance",sync);
    return () => {
      window.removeEventListener("storage",sync);
      window.removeEventListener("appearance",sync);
    };
  },[]);
  const Icon = theme === "system" ? Monitor : theme === "dark" ? Moon : Sun;
  return <label className="theme-toggle" title={"Theme: " + theme}>
    <Icon size={17}/>
    <select aria-label="Theme" value={theme} onChange={event=>{
      const next = event.target.value as Theme;
      try { localStorage.setItem(key,next); window.dispatchEvent(new Event("appearance")); }
      catch { document.documentElement.classList.toggle("dark",next==="dark"); setTheme(next); }
    }}>
      <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
    </select>
  </label>;
}
