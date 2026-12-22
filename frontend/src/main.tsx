import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./style.css";
import { Workspace } from "./Workspace";
createRoot(document.getElementById("root")!).render(
  location.pathname === "/" ||
    location.pathname === "/v1" ||
    location.pathname.startsWith("/auth/callback/") ||
    /^#(invite|share|friend)=/.test(location.hash) ? (
    <Workspace />
  ) : (
    <App />
  ),
);
