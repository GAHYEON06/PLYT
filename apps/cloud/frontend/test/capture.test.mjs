import assert from "node:assert/strict";
import { test } from "node:test";
import { captureGame, captureSources } from "../src/capture12.ts";

test("각 송출 버튼은 선택한 공유 종류를 브라우저에 전달하고 다른 화면은 중지한다", async () => {
  const oldStream = globalThis.MediaStream;
  const oldDevices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  let options, selected, stopped;
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      async getDisplayMedia(value) {
        options = value;
        const screen = {
          readyState: "live",
          getSettings: () => ({ displaySurface: selected }),
          stop: () => {
            stopped = true;
          },
        };
        return {
          getAudioTracks: () => [],
          getVideoTracks: () => [screen],
          getTracks: () => [screen],
        };
      },
    },
  });
  globalThis.MediaStream = class {
    constructor(tracks) {
      this.tracks = tracks;
    }
    getTracks() {
      return this.tracks;
    }
  };
  try {
    for (const target of Object.keys(captureSources)) {
      selected = target;
      stopped = false;
      const input = await captureGame(false, false, "720p 30", target);
      assert.equal(options.video.displaySurface, target);
      assert.equal(
        options.monitorTypeSurfaces,
        target === "monitor" ? undefined : "exclude",
      );
      assert.equal(stopped, false);
      input.close();
      assert(stopped);
      selected = target === "window" ? "monitor" : "window";
      stopped = false;
      await assert.rejects(
        captureGame(false, false, "720p 30", target),
        /다른 종류/,
      );
      assert(stopped);
    }
  } finally {
    if (oldStream) globalThis.MediaStream = oldStream;
    else delete globalThis.MediaStream;
    if (oldDevices)
      Object.defineProperty(navigator, "mediaDevices", oldDevices);
    else delete navigator.mediaDevices;
  }
});
