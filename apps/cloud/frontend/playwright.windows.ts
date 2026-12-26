import config from "./playwright.config";
process.env.PLYT_WIN_TEST = "1";
export default {
  ...config,
  webServer: {command:"node lab/windows.mjs --test",url:"http://127.0.0.1:5198/api/health",reuseExistingServer:false},
};
