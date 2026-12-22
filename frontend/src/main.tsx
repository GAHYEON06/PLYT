import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./style.css";
import { Workspace } from "./Workspace";
// Preserve room links issued by Play Lab before it moved to /lab.
const legacyRoom =
  location.pathname === "/" &&
  /^#(?:invite_[\w-]+|[\w-]{1,64})$/.test(location.hash);
const lab = /^\/lab\/?$/.test(location.pathname) || legacyRoom;
createRoot(document.getElementById("root")!).render(
  lab ? <App /> : <Workspace />,
);
