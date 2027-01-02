import React from "react";
import { createRoot } from "react-dom/client";
import { ReplayStudio } from "../src/ReplayStudio";
export function mount(video: HTMLVideoElement) {
  createRoot(document.getElementById("root")!).render(
    <ReplayStudio streamId="studio" video={video} busy={false} />,
  );
}
