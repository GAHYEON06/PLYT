#include "plyt.hpp"
long long now() {
  return std::chrono::duration_cast<std::chrono::seconds>(
             std::chrono::system_clock::now().time_since_epoch())
      .count();
}
std::string hex(const unsigned char *p, int n) {
  const char *h = "0123456789abcdef";
  std::string s;
  for (int i = 0; i < n; i++) {
    s += h[p[i] >> 4];
    s += h[p[i] & 15];
  }
  return s;
}
std::string randomKey() {
  unsigned char b[32];
#ifdef _WIN32
  if (BCryptGenRandom(nullptr, b, 32, BCRYPT_USE_SYSTEM_PREFERRED_RNG) != 0)
    throw std::runtime_error("Random source failed");
#else
  if (RAND_bytes(b, 32) != 1)
    throw std::runtime_error("Random source failed");
#endif
  return hex(b, 32);
}
std::string hashPassword(std::string p, std::string salt) {
  unsigned char out[32];
#ifdef _WIN32
  BCRYPT_ALG_HANDLE alg = nullptr;
  if (BCryptOpenAlgorithmProvider(&alg, BCRYPT_SHA256_ALGORITHM, nullptr,
                                  BCRYPT_ALG_HANDLE_HMAC_FLAG) != 0)
    throw std::runtime_error("Crypto failed");
  auto rc = BCryptDeriveKeyPBKDF2(alg, (PUCHAR)p.data(), (ULONG)p.size(),
                                  (PUCHAR)salt.data(), (ULONG)salt.size(),
                                  210000, out, 32, 0);
  BCryptCloseAlgorithmProvider(alg, 0);
  if (rc != 0)
    throw std::runtime_error("Crypto failed");
#else
  if (PKCS5_PBKDF2_HMAC(p.data(), (int)p.size(),
                        (const unsigned char *)salt.data(), (int)salt.size(),
                        210000, EVP_sha256(), 32, out) != 1)
    throw std::runtime_error("Crypto failed");
#endif
  return hex(out, 32);
}
bool same(const std::string &a, const std::string &b) {
  unsigned int d = (unsigned int)(a.size() ^ b.size());
  for (size_t i = 0; i < a.size() && i < b.size(); i++)
    d |= a[i] ^ b[i];
  return d == 0;
}
