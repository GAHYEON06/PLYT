#define NOMINMAX
#include <algorithm>
#include <cmath>
#include <string>
#include <vector>
#include <windows.h>

// Small independent test window. A flash and 440 Hz pulse share one game clock.
static int paddle = 180, score = 0;
static ULONGLONG start;
static ULONGLONG lifetime = 90000;
static bool wide = false;
LRESULT CALLBACK proc(HWND h, UINT m, WPARAM w, LPARAM l) {
  if (m == WM_TIMER) {
    if (GetTickCount64() - start > lifetime)
      DestroyWindow(h);
    else
      InvalidateRect(h, nullptr, FALSE);
    return 0;
  }
  if (m == WM_KEYDOWN && w == VK_ESCAPE) {
    DestroyWindow(h);
    return 0;
  }
  if (m == WM_APP + 1 || (m == WM_KEYDOWN && w == VK_F11)) {
    wide = !wide;
    SetWindowLongPtr(h, GWL_STYLE,
                     wide ? WS_POPUP | WS_VISIBLE
                          : WS_OVERLAPPEDWINDOW | WS_VISIBLE);
    SetWindowPos(h, nullptr, wide ? 0 : 80, wide ? 0 : 80,
                 wide ? GetSystemMetrics(SM_CXSCREEN) : 640,
                 wide ? GetSystemMetrics(SM_CYSCREEN) : 360,
                 SWP_NOACTIVATE | SWP_NOZORDER | SWP_FRAMECHANGED);
    return 0;
  }
  if (m == WM_PAINT) {
    PAINTSTRUCT ps;
    auto dc = BeginPaint(h, &ps);
    RECT r;
    GetClientRect(h, &r);
    auto t = GetTickCount64() - start;
    if (GetForegroundWindow() == h)
      paddle += 8 * ((GetAsyncKeyState(VK_RIGHT) < 0) -
                     (GetAsyncKeyState(VK_LEFT) < 0));
    int x = int((t / 6) % std::max(1L, r.right - 25)),
        y = int(t % 1000) * (r.bottom - 45) / 1000;
    static int last = -1;
    if (int(t / 1000) != last) {
      last = int(t / 1000);
      if (x >= paddle && x < paddle + 100)
        score++;
    }
    FillRect(
        dc, &r,
        (HBRUSH)GetStockObject(t % 1000 < 180 ? WHITE_BRUSH : BLACK_BRUSH));
    RECT ball{x, y, x + 20, y + 20},
        bar{paddle, r.bottom - 25, paddle + 100, r.bottom - 16};
    FillRect(dc, &ball, (HBRUSH)GetStockObject(GRAY_BRUSH));
    FillRect(dc, &bar, (HBRUSH)GetStockObject(GRAY_BRUSH));
    auto s = L"PLYT Catch   |   Left / Right   |   F11   |   " +
             std::to_wstring(score);
    TextOut(dc, 8, 8, s.c_str(), int(s.size()));
    EndPaint(h, &ps);
    return 0;
  }
  if (m == WM_DESTROY) {
    PostQuitMessage(0);
    return 0;
  }
  return DefWindowProc(h, m, w, l);
}
int WINAPI wWinMain(HINSTANCE inst, HINSTANCE, LPWSTR args, int) {
  WNDCLASS wc{};
  wc.lpfnWndProc = proc;
  wc.hInstance = inst;
  wc.lpszClassName = L"PlytCatch";
  RegisterClass(&wc);
  auto hwnd =
      CreateWindow(wc.lpszClassName, L"PLYT Capture Lab", WS_OVERLAPPEDWINDOW,
                   80, 80, 640, 360, nullptr, nullptr, inst, nullptr);
  if (!hwnd)
    return 2;
  ShowWindow(hwnd, SW_SHOWNOACTIVATE);
  HWAVEOUT out{};
  WAVEFORMATEX fmt{WAVE_FORMAT_PCM, 2, 48000, 192000, 4, 16, 0};
  std::vector<short> data(96000);
  double hz = *args ? wcstod(args, nullptr) : 440;
  for (int i = 0; i < 8640; i++)
    data[2 * i] = data[2 * i + 1] =
        short(1500 * sin(6.283185307 * hz * i / 48000));
  WAVEHDR wave{};
  wave.lpData = (LPSTR)data.data();
  wave.dwBufferLength = 192000;
  wave.dwFlags = WHDR_BEGINLOOP | WHDR_ENDLOOP;
  wave.dwLoops = 100;
  if (!waveOutOpen(&out, WAVE_MAPPER, &fmt, 0, 0, 0))
    waveOutPrepareHeader(out, &wave, sizeof wave);
  wchar_t seconds[12]{};
  if (GetEnvironmentVariableW(L"PLYT_BENCH_SECONDS", seconds, 12) > 0)
    lifetime = 1000ULL * (std::clamp(_wtoi(seconds), 1, 1800) + 30);
  start = GetTickCount64();
  if (out)
    waveOutWrite(out, &wave, sizeof wave);
  SetTimer(hwnd, 1, GetEnvironmentVariableW(L"PLYT_LAB_FAST",nullptr,0)?12:30, nullptr);
  MSG msg;
  while (GetMessage(&msg, nullptr, 0, 0) > 0)
    DispatchMessage(&msg);
  if (out) {
    waveOutReset(out);
    waveOutUnprepareHeader(out, &wave, sizeof wave);
    waveOutClose(out);
  }
  return 0;
}
