import { build } from "esbuild";
import { readFileSync } from "node:fs";
import type { Plugin } from "vite";

// Render the same hero used by the client. No user-specific markup is cached.
export function firstView(): Plugin {
  return {
    name: "orumi-first-view",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      async handler(html) {
        const bundle = await build({
          stdin: {
            resolveDir: process.cwd(),
            loader: "tsx",
            contents: `
              import { renderToStaticMarkup } from "react-dom/server";
              import { MemoryRouter } from "react-router";
              import { EarlyNavigation, FirstView } from "./src/app/landing/FirstView";
              export default renderToStaticMarkup(<MemoryRouter><EarlyNavigation/><FirstView/></MemoryRouter>);
            `,
          },
          write: false,
          bundle: true,
          platform: "node",
          format: "cjs",
          jsx: "automatic",
          loader: { ".css": "empty" },
          packages: "external",
          define: { "process.env.NODE_ENV": '"production"' },
        });
        const { execFileSync } = await import("node:child_process");
        const markup = execFileSync(process.execPath, ["-"], {
          input:
            bundle.outputFiles[0].text +
            "\nprocess.stdout.write(module.exports.default);",
          encoding: "utf8",
        });
        const css = readFileSync("src/styles/first-view.css", "utf8");
        // Stylesheets after the hero only block subsequent rendering. Preload
        // them in the head so other routes don't pay a request waterfall.
        const styles: string[] = [];
        return html
          .replace(/<link rel="stylesheet"[^>]*>/g, (link) => {
            styles.push(link);
            return link.replace('rel="stylesheet"', 'rel="preload" as="style"');
          })
          .replace(
            '<div id="root"></div>',
            () => `
          <style>${css}</style>
          <div id="root"><div id="first-view" hidden>${markup}</div></div>
          <script>
            if (location.pathname === "/") {
              const hero = document.getElementById("first-view");
              hero.querySelector(".hero-friend").inert = true;
              try {
                if (localStorage.getItem("orumi:signed-in") === "1") {
                  hero.querySelectorAll('a[href="/login"]').forEach(a => {
                    a.setAttribute("href", "/dashboard");
                    a.textContent = "Dashboard";
                  });
                }
              } catch {}
              window.__orumiHeroT0 = performance.now();
              hero.hidden = false;
              hero.addEventListener("click", event => {
                if (!event.target.closest("summary")) hero.querySelector("details").open = false;
              });
            } else {
              document.getElementById("first-view").remove();
            }
          </script>
          ${styles.join("\n")}`,
          );
      },
    },
  };
}
