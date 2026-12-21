export const broadcastModes = {
  "720p 30": [1280, 720, 30],
  "480p 30": [854, 480, 30],
  "720p 60": [1280, 720, 60],
  "1080p 30": [1920, 1080, 30],
  "1080p 60 · 실험용": [1920, 1080, 60],
} as const;
export async function captureGame(
  sound: boolean,
  mic: boolean,
  mode: keyof typeof broadcastModes = "720p 30",
) {
  const [width, height, fps] = broadcastModes[mode];
  if (!navigator.mediaDevices?.getDisplayMedia)
    throw Error("Chrome 또는 Edge에서 localhost나 HTTPS 주소로 열어 주세요.");
  const display = await navigator.mediaDevices.getDisplayMedia({
    video: {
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
  } as DisplayMediaStreamOptions);
  const [screen] = display.getVideoTracks();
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
