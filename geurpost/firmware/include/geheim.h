/* =========================================================
   GEURPOST — codes en versleuteling (C++, mbedTLS)
   Doet precies hetzelfde als ../../protocol.js. Zie de uitleg daar.
   ========================================================= */
#pragma once
#include <mbedtls/ecdh.h>
#include <mbedtls/ecp.h>
#include <mbedtls/gcm.h>
#include <mbedtls/sha256.h>
#include <mbedtls/version.h>

#include <array>
#include <cstdint>
#include <cstring>
#include <string>

namespace geur {

using Bytes = std::string;                      // ruwe bytes, niet per se tekst
using Rng = int (*)(void*, unsigned char*, size_t);

static const char ALFABET[] = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

#if MBEDTLS_VERSION_MAJOR < 3
#define mbedtls_sha256 mbedtls_sha256_ret       // oudere mbedTLS op een gewone computer
#endif

inline Bytes sha256(const Bytes& in) {
  unsigned char uit[32];
  mbedtls_sha256(reinterpret_cast<const unsigned char*>(in.data()), in.size(), uit, 0);
  return Bytes(reinterpret_cast<char*>(uit), 32);
}

inline std::string hex(const Bytes& b) {
  static const char* c = "0123456789abcdef";
  std::string r;
  for (unsigned char x : b) { r += c[x >> 4]; r += c[x & 15]; }
  return r;
}

/* 10 bytes -> 16 tekens */
inline std::string naarCode(const Bytes& b10) {
  std::string uit;
  uint32_t buf = 0;
  int bits = 0;
  for (unsigned char b : b10) {
    buf = (buf << 8) | b;
    bits += 8;
    while (bits >= 5) { bits -= 5; uit += ALFABET[(buf >> bits) & 31]; }
    buf &= (1u << bits) - 1;
  }
  return uit;
}

inline std::string toonCode(const std::string& soort, const std::string& code) {
  std::string r = soort;
  for (size_t i = 0; i < code.size(); i += 4) r += "-" + code.substr(i, 4);
  return r;
}

struct Machine {
  std::string sleutel, adres, basis;
  Bytes adresSleutel, baasSleutel, prive, pub;
};

inline bool maakMachine(const std::string& sleutel, Machine& m, Rng rng, void* rngCtx = nullptr) {
  m.sleutel = sleutel;
  m.adres = naarCode(sha256("geurpost/adres/" + sleutel).substr(0, 10));
  m.basis = "geurpost/1/" + hex(sha256("geurpost/postbus/" + m.adres).substr(0, 16));
  m.adresSleutel = sha256("geurpost/bericht/" + m.adres);
  m.baasSleutel = sha256("geurpost/baas/" + sleutel);

  /* prive = hash mod (n-1) + 1, pub = prive * G */
  Bytes h = sha256("geurpost/prive/" + sleutel);
  mbedtls_ecp_group g; mbedtls_ecp_point q; mbedtls_mpi d, n1;
  mbedtls_ecp_group_init(&g); mbedtls_ecp_point_init(&q); mbedtls_mpi_init(&d); mbedtls_mpi_init(&n1);
  unsigned char ruw[65]; size_t len = 0;
  bool ok = !mbedtls_ecp_group_load(&g, MBEDTLS_ECP_DP_SECP256R1)
    && !mbedtls_mpi_read_binary(&d, reinterpret_cast<const unsigned char*>(h.data()), 32)
    && !mbedtls_mpi_sub_int(&n1, &g.N, 1)
    && !mbedtls_mpi_mod_mpi(&d, &d, &n1)
    && !mbedtls_mpi_add_int(&d, &d, 1)
    && !mbedtls_ecp_mul(&g, &q, &d, &g.G, rng, rngCtx)
    && !mbedtls_mpi_write_binary(&d, ruw, 32);
  if (ok) m.prive.assign(reinterpret_cast<char*>(ruw), 32);
  ok = ok && !mbedtls_ecp_point_write_binary(&g, &q, MBEDTLS_ECP_PF_UNCOMPRESSED, &len, ruw, sizeof ruw) && len == 65;
  if (ok) m.pub.assign(reinterpret_cast<char*>(ruw), 65);
  mbedtls_mpi_free(&n1); mbedtls_mpi_free(&d); mbedtls_ecp_point_free(&q); mbedtls_ecp_group_free(&g);
  return ok;
}

/* 01 | nonce(12) | tekst + tag(16) */
inline Bytes sluit(const Bytes& sleutel, const std::string& topic, const Bytes& tekst, Rng rng, void* rngCtx = nullptr) {
  unsigned char iv[12], tag[16];
  rng(rngCtx, iv, sizeof iv);
  Bytes ct(tekst.size(), '\0');
  mbedtls_gcm_context c; mbedtls_gcm_init(&c);
  bool ok = !mbedtls_gcm_setkey(&c, MBEDTLS_CIPHER_ID_AES, reinterpret_cast<const unsigned char*>(sleutel.data()), 256)
    && !mbedtls_gcm_crypt_and_tag(&c, MBEDTLS_GCM_ENCRYPT, tekst.size(), iv, sizeof iv,
         reinterpret_cast<const unsigned char*>(topic.data()), topic.size(),
         reinterpret_cast<const unsigned char*>(tekst.data()), reinterpret_cast<unsigned char*>(&ct[0]), sizeof tag, tag);
  mbedtls_gcm_free(&c);
  if (!ok) return "";
  return Bytes("\x01", 1) + Bytes(reinterpret_cast<char*>(iv), 12) + ct + Bytes(reinterpret_cast<char*>(tag), 16);
}

/* `rest` = nonce | tekst | tag */
inline bool openRest(const Bytes& sleutel, const std::string& topic, const Bytes& rest, Bytes& uit) {
  if (rest.size() < 28) return false;
  size_t n = rest.size() - 28;
  auto p = reinterpret_cast<const unsigned char*>(rest.data());
  uit.assign(n, '\0');
  mbedtls_gcm_context c; mbedtls_gcm_init(&c);
  bool ok = !mbedtls_gcm_setkey(&c, MBEDTLS_CIPHER_ID_AES, reinterpret_cast<const unsigned char*>(sleutel.data()), 256)
    && !mbedtls_gcm_auth_decrypt(&c, n, p, 12, reinterpret_cast<const unsigned char*>(topic.data()), topic.size(),
         p + 12 + n, 16, p + 12, reinterpret_cast<unsigned char*>(&uit[0]));
  mbedtls_gcm_free(&c);
  return ok;
}

inline bool open(const Bytes& sleutel, const std::string& topic, const Bytes& env, Bytes& uit) {
  return env.size() >= 29 && env[0] == 1 && openRest(sleutel, topic, env.substr(1), uit);
}

/* 02 | efemere publieke sleutel(65) | nonce(12) | tekst + tag(16) */
inline bool openAls(const Machine& m, const std::string& topic, const Bytes& env, Bytes& uit, Rng rng, void* rngCtx = nullptr) {
  if (env.size() < 94 || env[0] != 2) return false;
  Bytes ef = env.substr(1, 65);
  mbedtls_ecp_group g; mbedtls_ecp_point q; mbedtls_mpi d, z;
  mbedtls_ecp_group_init(&g); mbedtls_ecp_point_init(&q); mbedtls_mpi_init(&d); mbedtls_mpi_init(&z);
  unsigned char ruw[32];
  bool ok = !mbedtls_ecp_group_load(&g, MBEDTLS_ECP_DP_SECP256R1)
    && !mbedtls_mpi_read_binary(&d, reinterpret_cast<const unsigned char*>(m.prive.data()), 32)
    && !mbedtls_ecp_point_read_binary(&g, &q, reinterpret_cast<const unsigned char*>(ef.data()), 65)
    && !mbedtls_ecp_check_pubkey(&g, &q)
    && !mbedtls_ecdh_compute_shared(&g, &z, &q, &d, rng, rngCtx)
    && !mbedtls_mpi_write_binary(&z, ruw, 32);
  mbedtls_mpi_free(&z); mbedtls_mpi_free(&d); mbedtls_ecp_point_free(&q); mbedtls_ecp_group_free(&g);
  if (!ok) return false;
  Bytes sleutel = sha256("geurpost/ecies/" + Bytes(reinterpret_cast<char*>(ruw), 32) + ef + m.adresSleutel);
  return openRest(sleutel, topic, env.substr(66), uit);
}

}  // namespace geur
