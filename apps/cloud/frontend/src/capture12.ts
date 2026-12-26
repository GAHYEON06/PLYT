export const broadcastModes = {
  "720p 30": [1280, 720, 30],
  "480p 30": [854, 480, 30],
  "720p 60": [1280, 720, 60],
  "1080p 30": [1920, 1080, 30],
  "1080p 60 · 실험용": [1920, 1080, 60],
} as const;
export const captureSources = {
  window: {
    label: "게임 창",
    icon: "game",
    hint: "공유 창에서 게임이 실행 중인 창을 선택하세요.",
  },
  monitor: {
    label: "전체 화면",
    icon: "image",
    hint: "공유할 모니터를 선택하세요. 알림과 다른 앱 화면도 함께 전달됩니다.",
  },
  browser: {
    label: "브라우저 탭",
    icon: "play",
    hint: "공유할 탭을 선택하세요. 소리를 보내려면 탭 오디오도 켜 주세요.",
  },
} as const;
export type CaptureSource = keyof typeof captureSources;
export async function captureGame(
  sound: boolean,
  mic: boolean,
  mode: keyof typeof broadcastModes = "720p 30",
  target?: CaptureSource,
) {
  const [width, height, fps] = broadcastModes[mode];
  if (!navigator.mediaDevices?.getDisplayMedia)
    throw Error("Chrome 또는 Edge에서 localhost나 HTTPS 주소로 열어 주세요.");
  const display = await navigator.mediaDevices.getDisplayMedia({
    video: {
      ...(target ? { displaySurface: target } : {}),
      frameRate: { ideal: fps, max: fps },
      width: { ideal: width, max: width },
      height: { ideal: height, max: height },
    },
    audio: sound
      ? {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        }
      : false,
    systemAudio: sound ? "include" : "exclude",
    windowAudio: sound ? "window" : "exclude",
    selfBrowserSurface: "exclude",
    ...(target && target !== "monitor"
      ? { monitorTypeSurfaces: "exclude" }
      : {}),
    surfaceSwitching: "exclude",
  } as DisplayMediaStreamOptions);
  const [screen] = display.getVideoTracks();
  const actual = screen?.getSettings().displaySurface;
  if (!screen || (target && actual && actual !== target)) {
    display.getTracks().forEach((t) => t.stop());
    throw Error(
      target
        ? captureSources[target].label +
            "을 선택해 주세요. 다른 종류의 화면은 송출하지 않았어요."
        : "화면을 다시 선택하세요.",
    );
  }
  const [game] = display.getAudioTracks();
  let voice: MediaStream | undefined;
  let mixer: AudioContext | undefined;
  const stream = new MediaStream([screen]);
  function close() {
    for (const source of [display, voice, stream])
      source?.getTracks().forEach((t) => t.stop());
    if (mixer && mixer.state !== "closed") void mixer.close();
  }
  try {
    if (mic) {
      mixer = new AudioContext({ sampleRate: 48000 });
      await mixer.resume();
      voice = await navigator.mediaDevices.getUserMedia({
        video: false,
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      const out = mixer.createMediaStreamDestination();
      for (const source of [game, voice.getAudioTracks()[0]]) {
        if (!source) continue;
        const gain = mixer.createGain();
        gain.gain.value = game ? 0.65 : 1;
        mixer
          .createMediaStreamSource(new MediaStream([source]))
          .connect(gain)
          .connect(out);
      }
      stream.addTrack(out.stream.getAudioTracks()[0]);
    } else if (game) stream.addTrack(game);
    if (screen.readyState === "ended") throw Error("화면 공유가 종료됐어요.");
    return { stream, game, microphone: voice?.getAudioTracks()[0], close };
  } catch (error) {
    close();
    throw error;
  }
}
export type Capture = Awaited<ReturnType<typeof captureGame>>;
