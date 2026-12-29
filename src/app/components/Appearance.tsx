import * as Menu from "@radix-ui/react-dropdown-menu";
import { Check } from "lucide-react";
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
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content",dark?"#0f1014":"#f6f7f9");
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
  function change(next: Theme) {
    const root = document.documentElement;
    root.classList.add("theme-transitioning");
    window.setTimeout(() => root.classList.remove("theme-transitioning"), 260);
    try {
      localStorage.setItem(key,next);
      window.dispatchEvent(new Event("appearance"));
    } catch {
      setTheme(next);
      root.classList.toggle("dark", next==="dark" ||
        (next==="system" && matchMedia("(prefers-color-scheme: dark)").matches));
    }
  }
  return <Menu.Root modal={false}>
    <Menu.Trigger className="theme-toggle" aria-label={"Theme: "+theme} title="Appearance" data-theme={theme}>
      <span key={theme} className="theme-toggle-icon" data-theme={theme} aria-hidden="true">
        <Icon size={17}/>
      </span>
    </Menu.Trigger>
    <Menu.Portal>
      <Menu.Content align="end" sideOffset={10} collisionPadding={12} className="theme-menu">
        <Menu.RadioGroup value={theme} onValueChange={next=>change(next as Theme)} aria-label="Appearance">
          {(["system","light","dark"] as const).map(mode=>{
            const Symbol = {system: Monitor, light: Sun, dark: Moon}[mode];
            return <Menu.RadioItem key={mode} value={mode} className="theme-choice">
              <Symbol size={16}/>{mode[0].toUpperCase()+mode.slice(1)}
              <Menu.ItemIndicator><Check size={16}/></Menu.ItemIndicator>
            </Menu.RadioItem>;
          })}
        </Menu.RadioGroup>
      </Menu.Content>
    </Menu.Portal>
  </Menu.Root>;
}
