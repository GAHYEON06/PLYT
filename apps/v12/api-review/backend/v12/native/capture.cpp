#define NOMINMAX
#include <windows.h>
#include <d3d11.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Graphics.Capture.h>
#include <winrt/Windows.Graphics.DirectX.Direct3D11.h>
#include <windows.graphics.capture.interop.h>
#include <windows.graphics.directx.direct3d11.interop.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <audioclientactivationparams.h>
#include <functiondiscoverykeys_devpkey.h>
#include <algorithm>
#include <cstdio>
#include <fcntl.h>
#include <io.h>
#include <string>
#include <thread>
#include <vector>
using namespace winrt;
using namespace winrt::Windows::Graphics::Capture;
using namespace winrt::Windows::Graphics::DirectX;
using namespace winrt::Windows::Graphics::DirectX::Direct3D11;
using std::vector;
using std::wstring;

static uint64_t clock100ns() {
  LARGE_INTEGER now, freq;
  QueryPerformanceFrequency(&freq);
  QueryPerformanceCounter(&now);
  return uint64_t(now.QuadPart * (10000000.0 / freq.QuadPart));
}
static void packet(uint64_t time, uint32_t w, uint32_t h, const void *data,
                   uint32_t size) {
  uint32_t header[] = {uint32_t(time), uint32_t(time >> 32), w, h, size};
  if (fwrite(header, 1, 20, stdout) != 20 ||
      fwrite(data, 1, size, stdout) != size || fflush(stdout))
    exit(0);
}
static void item(wstring kind, wstring id, wstring title) {
  for (auto &c : title)
    if (c < 32)
      c = L' ';
  auto s = to_string(kind + L"\t" + id + L"\t" + title + L"\n");
  fwrite(s.data(), 1, s.size(), stdout);
}
static auto devices() {
  return create_instance<IMMDeviceEnumerator>(__uuidof(MMDeviceEnumerator));
}
static void sources() {
  EnumWindows(
      [](HWND hwnd, LPARAM) -> BOOL {
        wchar_t title[512] = {};
        DWORD pid = 0;
        GetWindowThreadProcessId(hwnd, &pid);
        if (IsWindowVisible(hwnd) && !GetWindow(hwnd, GW_OWNER) &&
            GetWindowText(hwnd, title, 512))
          item(L"window",
               std::to_wstring(uintptr_t(hwnd)) + L":" + std::to_wstring(pid),
               title);
        return TRUE;
      },
      0);
  EnumDisplayMonitors(
      nullptr, nullptr,
      [](HMONITOR m, HDC, LPRECT, LPARAM) -> BOOL {
        MONITORINFOEX info = {sizeof(info)};
        if (GetMonitorInfo(m, &info))
          item(L"monitor", std::to_wstring(uintptr_t(m)), info.szDevice);
        return TRUE;
      },
      0);
  com_ptr<IMMDeviceCollection> list;
  check_hresult(
      devices()->EnumAudioEndpoints(eCapture, DEVICE_STATE_ACTIVE, list.put()));
  UINT count = 0;
  list->GetCount(&count);
  for (UINT i = 0; i < count; i++) {
    com_ptr<IMMDevice> d;
    com_ptr<IPropertyStore> props;
    LPWSTR id = nullptr;
    PROPVARIANT name{};
    if (SUCCEEDED(list->Item(i, d.put())) && SUCCEEDED(d->GetId(&id)) &&
        SUCCEEDED(d->OpenPropertyStore(STGM_READ, props.put())) &&
        SUCCEEDED(props->GetValue(PKEY_Device_FriendlyName, &name)) &&
        name.vt == VT_LPWSTR)
      item(L"mic", id, name.pwszVal);
    PropVariantClear(&name);
    CoTaskMemFree(id);
  }
}
static HANDLE consumed = nullptr;
static void video(bool window, wstring id) {
  wchar_t name[96]{};
  const size_t capacity=4096ULL*2160*4;
  HANDLE mapping=GetEnvironmentVariableW(L"PLYT_FRAME_MAP",name,96)?
    OpenFileMappingW(FILE_MAP_WRITE,FALSE,name):nullptr;
  auto shared=mapping?static_cast<BYTE*>(MapViewOfFile(mapping,FILE_MAP_WRITE,0,0,capacity)):nullptr;
  const bool fast = GetEnvironmentVariableW(L"PLYT_CAPTURE_60", nullptr, 0)>0;
  auto handle = std::stoull(id);
  auto hwnd = reinterpret_cast<HWND>(handle);
  DWORD pid = 0;
  if (window && (!GetWindowThreadProcessId(hwnd, &pid) ||
                 pid != std::stoul(id.substr(id.find(L':') + 1))))
    throw hresult_invalid_argument();
  GraphicsCaptureItem target{nullptr};
  auto factory = get_activation_factory<GraphicsCaptureItem,
                                        IGraphicsCaptureItemInterop>();
  if (window)
    check_hresult(factory->CreateForWindow(hwnd, guid_of<GraphicsCaptureItem>(),
                                           put_abi(target)));
  else
    check_hresult(factory->CreateForMonitor(reinterpret_cast<HMONITOR>(handle),
                                            guid_of<GraphicsCaptureItem>(),
                                            put_abi(target)));
  com_ptr<ID3D11Device> dev;
  com_ptr<ID3D11DeviceContext> ctx;
  check_hresult(D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr,
                                  D3D11_CREATE_DEVICE_BGRA_SUPPORT, nullptr, 0,
                                  D3D11_SDK_VERSION, dev.put(), nullptr,
                                  ctx.put()));
  com_ptr<::IInspectable> inspect;
  check_hresult(CreateDirect3D11DeviceFromDXGIDevice(
      dev.as<IDXGIDevice>().get(), inspect.put()));
  auto device = inspect.as<IDirect3DDevice>();
  auto size = target.Size();
  auto format = DirectXPixelFormat::B8G8R8A8UIntNormalized;
  auto pool =
      Direct3D11CaptureFramePool::CreateFreeThreaded(device, format, 2, size);
  auto session = pool.CreateCaptureSession(target);
  auto ended = std::make_shared<std::atomic_bool>(false);
  target.Closed([ended](auto &&, auto &&) { *ended = true; });
  session.StartCapture();
  com_ptr<ID3D11Texture2D> staging;
  vector<unsigned char> pixels;
  uint64_t next = 0;
  while (!*ended && (!window || IsWindow(hwnd))) {
    auto frame = pool.TryGetNextFrame();
    if (!frame) {
      Sleep(3);
      continue;
    }
    auto s = frame.ContentSize();
    if (s.Width < 1 || s.Height < 1)
      continue;
    if (s.Width != size.Width || s.Height != size.Height) {
      frame.Close();
      size = s;
      staging = nullptr;
      pool.Recreate(device, format, 2, size);
      continue;
    }
    auto stamp = uint64_t(frame.SystemRelativeTime().count());
    if (stamp < next)
      continue;
    // Keep a fixed 60 Hz cadence; a late frame must not push out the next tick.
    if (fast) {
      constexpr uint64_t period = 10000000 / 60;
      if (!next || stamp > next + 2 * period)
        next = stamp + period / 2;
      else
        next += period;
    } else {
      next = stamp + 315000;
    }
    auto access = frame.Surface()
                      .as<::Windows::Graphics::DirectX::Direct3D11::
                              IDirect3DDxgiInterfaceAccess>();
    com_ptr<ID3D11Texture2D> src;
    check_hresult(
        access->GetInterface(__uuidof(ID3D11Texture2D), src.put_void()));
    D3D11_TEXTURE2D_DESC desc{};
    src->GetDesc(&desc);
    if (desc.Width != UINT(s.Width) || desc.Height != UINT(s.Height)) {
      frame.Close();
      staging = nullptr;
      pool.Recreate(device, format, 2, size);
      continue;
    }
    if (!staging) {
      desc.Usage = D3D11_USAGE_STAGING;
      desc.BindFlags = 0;
      desc.MiscFlags = 0;
      desc.CPUAccessFlags = D3D11_CPU_ACCESS_READ;
      check_hresult(dev->CreateTexture2D(&desc, nullptr, staging.put()));
      pixels.clear();
    }
    ctx->CopyResource(staging.get(), src.get());
    D3D11_MAPPED_SUBRESOURCE map{};
    check_hresult(ctx->Map(staging.get(), 0, D3D11_MAP_READ, 0, &map));
    const auto length = uint32_t(s.Width*s.Height*4);
    const bool packed=map.RowPitch==UINT(s.Width*4);
    const bool mapped=shared && length<=capacity && consumed;
    if(mapped){
      if(packed)memcpy(shared,map.pData,length);
      else for(int y=0;y<s.Height;y++)
        memcpy(shared+y*s.Width*4,(BYTE*)map.pData+y*map.RowPitch,s.Width*4);
    } else if(packed) {
      packet(stamp,s.Width,s.Height,map.pData,length);
    } else {
      pixels.resize(length);
      for (int y = 0; y < s.Height; y++)
        memcpy(pixels.data() + y * s.Width * 4,
               (BYTE *)map.pData + y * map.RowPitch, s.Width * 4);
    }
    ctx->Unmap(staging.get(), 0);
    frame.Close();
    if(mapped){
      packet(stamp,s.Width,s.Height,"",0);
      if(WaitForSingleObject(consumed,5000)!=WAIT_OBJECT_0)throw hresult_error(E_FAIL);
    } else if(!packed)packet(stamp, s.Width, s.Height, pixels.data(), length);
  }
  session.Close();
  pool.Close();
  if(shared)UnmapViewOfFile(shared);
  if(mapping)CloseHandle(mapping);
}

struct Activated
    : implements<Activated, IActivateAudioInterfaceCompletionHandler> {
  HANDLE ready = CreateEvent(nullptr, FALSE, FALSE, nullptr);
  ~Activated() { CloseHandle(ready); }
  HRESULT __stdcall
  ActivateCompleted(IActivateAudioInterfaceAsyncOperation *) noexcept override {
    SetEvent(ready);
    return S_OK;
  }
};
static void audio(wstring mode, wstring id) {
  com_ptr<IAudioClient> client;
  bool mic = mode == L"mic";
  if (mode == L"process") {
    AUDIOCLIENT_ACTIVATION_PARAMS params{};
    params.ActivationType = AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK;
    params.ProcessLoopbackParams.TargetProcessId = std::stoul(id);
    params.ProcessLoopbackParams.ProcessLoopbackMode =
        PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE;
    PROPVARIANT prop{};
    prop.vt = VT_BLOB;
    prop.blob = {sizeof(params), (BYTE *)&params};
    auto handler = make_self<Activated>();
    com_ptr<IActivateAudioInterfaceAsyncOperation> op;
    check_hresult(ActivateAudioInterfaceAsync(
        VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK, __uuidof(IAudioClient), &prop,
        handler.get(), op.put()));
    if (WaitForSingleObject(handler->ready, 8000) != WAIT_OBJECT_0)
      throw hresult_error(E_FAIL);
    HRESULT result;
    com_ptr<::IUnknown> unk;
    check_hresult(op->GetActivateResult(&result, unk.put()));
    check_hresult(result);
    client = unk.as<IAudioClient>();
  } else {
    com_ptr<IMMDevice> d;
    auto e = devices();
    if (mic)
      check_hresult(e->GetDevice(id.c_str(), d.put()));
    else
      check_hresult(e->GetDefaultAudioEndpoint(eRender, eConsole, d.put()));
    check_hresult(d->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr,
                              client.put_void()));
  }
  WAVEFORMATEX fmt{WAVE_FORMAT_PCM, 2, 48000, 192000, 4, 16, 0};
  DWORD flags = mic ? 0 : AUDCLNT_STREAMFLAGS_LOOPBACK;
  if (mode != L"process")
    flags |= AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM |
             AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY;
  check_hresult(client->Initialize(AUDCLNT_SHAREMODE_SHARED, flags, 1000000, 0,
                                   &fmt, nullptr));
  com_ptr<IAudioCaptureClient> input;
  check_hresult(
      client->GetService(__uuidof(IAudioCaptureClient), input.put_void()));
  check_hresult(client->Start());
  packet(clock100ns(), 0, 0, "", 0);
  for (;;) {
    BYTE *p = nullptr;
    UINT32 n = 0;
    DWORD status = 0;
    UINT64 stamp = 0;
    auto hr = input->GetBuffer(&p, &n, &status, nullptr, &stamp);
    check_hresult(hr);
    if (hr == AUDCLNT_S_BUFFER_EMPTY) {
      Sleep(3);
      continue;
    }
    if (!stamp || (status & AUDCLNT_BUFFERFLAGS_TIMESTAMP_ERROR))
      stamp = clock100ns() - n * 10000000ULL / 48000;
    vector<BYTE> data(n * 4);
    if (!(status & AUDCLNT_BUFFERFLAGS_SILENT))
      memcpy(data.data(), p, n * 4);
    check_hresult(input->ReleaseBuffer(n));
    packet(stamp, 0, 0, data.data(), uint32_t(data.size()));
  }
}
int wmain(int argc, wchar_t **argv) {
  _setmode(_fileno(stdout), _O_BINARY);
  try {
    init_apartment();
    if (argc == 2 && wstring(argv[1]) == L"list")
      sources();
    else if (argc == 3) {
      // The launcher owns a private pipe. Never keep capturing after it exits.
      consumed=CreateEventW(nullptr,FALSE,FALSE,nullptr);
      if (GetFileType(GetStdHandle(STD_INPUT_HANDLE)) == FILE_TYPE_PIPE)
        std::thread([] {
          char c;
          DWORD read;
          while (
              ReadFile(GetStdHandle(STD_INPUT_HANDLE), &c, 1, &read, nullptr) &&
              read) {
            if(c=='1')SetEvent(consumed);
          }
          ExitProcess(0);
        }).detach();
      wstring mode = argv[1];
      if (mode == L"window" || mode == L"monitor")
        video(mode == L"window", argv[2]);
      else if (mode == L"process" || mode == L"mic" || mode == L"system")
        audio(mode, argv[2]);
      else
        return 2;
    } else
      return 2;
  } catch (hresult_error const &e) {
    fprintf(stderr, "Windows HRESULT %08X\n", unsigned(e.code().value));
    return 1;
  } catch (...) {
    return 2;
  }
}
