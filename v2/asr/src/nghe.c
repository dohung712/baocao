// Bộ nghe tiếng Anh chạy ngay trên điện thoại (D147): mạng Conformer CTC nhỏ của NVIDIA NeMo, viết gọn cho WebAssembly SIMD.
//   Không dùng onnxruntime-web vì bản đó đòi giữ sẵn 4 GB bộ nhớ dùng chung, iPhone hay từ chối. File này chỉ cần khoảng 72 MB, chạy 1 luồng.
//   Dựng: clang -O3 --target=wasm32 -msimd128 -ffast-math -ffreestanding -nostdlib -Wl,--no-entry -Wl,-z,stack-size=65536 -Wl,--strip-all -o nghe.wasm nghe.c
#include <wasm_simd128.h>
#define OUT(n) __attribute__((export_name(n)))
typedef v128_t V; typedef float f; typedef unsigned U;
enum { NL = 16, D = 176, H = 4, DK = 44, F = 704, K = 31, C = 1025, CP = 1032, MEL = 80, SUB = 20 };
#define ld wasm_v128_load
#define st wasm_v128_store
#define add wasm_f32x4_add
#define mul wasm_f32x4_mul
#define sp wasm_f32x4_splat
#define ls(p) wasm_v128_load32_splat(p)
extern unsigned char __heap_base; static U top = 0;
void *memset(void *d, int c, unsigned long n) { unsigned char *p = d; while (n--) *p++ = (unsigned char)c; return d; }
void *memcpy(void *d, const void *s, unsigned long n) { unsigned char *p = d; const unsigned char *q = s; while (n--) *p++ = *q++; return d; }
OUT("lay") void *take(U n) {   // xin bộ nhớ, không trả lại
  if (!top) top = (U)&__heap_base; U p = (top + 15) & ~15u, end = p + n, have = __builtin_wasm_memory_size(0) << 16;
  if (end > have && __builtin_wasm_memory_grow(0, (end - have + 65535) >> 16) == (unsigned long)-1) return 0;
  top = end; return (void *)p;
}
OUT("moc") U mark(void) { return top; } OUT("ve") void back(U t) { top = t; }

typedef struct { int in, out; f *w, *b; } Lin;   // w: từng dải 8 cột ra
typedef struct { f *g, *b; } Nor;
typedef struct { Nor n1, na, nc, n2, no; Lin a1, a2, q, k, v, p, o, c1, c2, b1, b2; f *u, *vv, *dw, *db; } Layer;
static Layer L[NL]; static Lin sub2, subo, dec; static f *c0, *c0b; static const unsigned char *rd;
static f *vec(int n) { f *p = take(((n + 7) & ~7) * 4), *r = p; const unsigned char *s = rd; memset(p, 0, ((n + 7) & ~7) * 4); memcpy(r, s, n * 4); rd += n * 4; return p; }
static Lin mat(int in, int out, int bias) {
  Lin l = { in, out, take(((out + 7) & ~7) * in * 4), 0 }; const unsigned char *sc = rd; const signed char *q = (const signed char *)(rd + out * 4); rd += out * 4 + in * out;
  for (int j = 0; j < out; j += 8) { f s[8] = { 0 }; int m = out - j < 8 ? out - j : 8; memcpy(s, sc + j * 4, m * 4); f *w = l.w + j * in; for (int i = 0; i < in; i++) for (int t = 0; t < 8; t++) w[i * 8 + t] = t < m ? q[i * out + j + t] * s[t] : 0; }
  if (bias) l.b = vec(out); return l;
}
static Nor nor(void) { Nor n; n.g = vec(D); n.b = vec(D); return n; }
OUT("nap") int init(const unsigned char *raw) {   // đọc file trọng số, trả số byte đã đọc
  rd = raw; c0 = vec(9 * D); c0b = vec(D); sub2 = mat(9 * D, D, 1); subo = mat(SUB * D, D, 1);
  for (int i = 0; i < NL; i++) { Layer *l = L + i;
    l->n1 = nor(); l->a1 = mat(D, F, 1); l->a2 = mat(F, D, 1); l->na = nor(); l->q = mat(D, D, 1); l->k = mat(D, D, 1); l->v = mat(D, D, 1); l->p = mat(D, D, 0); l->u = vec(D); l->vv = vec(D); l->o = mat(D, D, 1);
    l->nc = nor(); l->c1 = mat(D, 2 * D, 1); l->dw = vec(K * D); l->db = vec(D); l->c2 = mat(D, D, 1); l->n2 = nor(); l->b1 = mat(D, F, 1); l->b2 = mat(F, D, 1); l->no = nor(); }
  dec = mat(D, C, 1); return (int)(rd - raw);
}
static inline V vexp(V x) {
  x = wasm_f32x4_max(wasm_f32x4_min(x, sp(87.f)), sp(-87.f)); V n = wasm_f32x4_nearest(mul(x, sp(1.44269504f))), r = wasm_f32x4_sub(wasm_f32x4_sub(x, mul(n, sp(0.693359375f))), mul(n, sp(-2.12194440e-4f))), p = sp(1.9875691500e-4f);
  p = add(mul(p, r), sp(1.3981999507e-3f)); p = add(mul(p, r), sp(8.3334519073e-3f)); p = add(mul(p, r), sp(4.1665795894e-2f)); p = add(mul(p, r), sp(1.6666665459e-1f)); p = add(mul(p, r), sp(5.0000001201e-1f)); p = add(mul(p, r), sp(1.f)); p = add(mul(p, r), sp(1.f));
  return mul(p, wasm_i32x4_shl(wasm_i32x4_add(wasm_i32x4_trunc_sat_f32x4(n), wasm_i32x4_splat(127)), 23));
}
static inline V sig(V x) { return wasm_f32x4_div(sp(1.f), add(sp(1.f), vexp(wasm_f32x4_neg(x)))); }
static void swish(f *x, int n) { for (int i = 0; i < n; i += 4) { V a = ld(x + i); st(x + i, mul(a, sig(a))); } }
// y[n][out] = x[n][in] * W + b, mỗi lượt 4 dòng × 8 cột
static void mm(const f *x, int n, const Lin *l, f *y, int ys) {
  const int in = l->in, op = (l->out + 7) & ~7;
  for (int i = 0; i < n; i += 4) { const int r = n - i;
    const f *x0 = x + i * in, *x1 = r > 1 ? x0 + in : x0, *x2 = r > 2 ? x1 + in : x0, *x3 = r > 3 ? x2 + in : x0; f *y0 = y + i * ys, *y1 = y0 + ys, *y2 = y1 + ys, *y3 = y2 + ys;
    for (int j = 0; j < op; j += 8) { const f *w = l->w + j * in; V a = l->b ? ld(l->b + j) : sp(0), b = l->b ? ld(l->b + j + 4) : sp(0), c = a, d = b, e = a, g = b, h = a, m = b;
      for (int k = 0; k < in; k++, w += 8) { V p = ld(w), q = ld(w + 4), s = ls(x0 + k); a = add(a, mul(s, p)); b = add(b, mul(s, q)); s = ls(x1 + k); c = add(c, mul(s, p)); d = add(d, mul(s, q)); s = ls(x2 + k); e = add(e, mul(s, p)); g = add(g, mul(s, q)); s = ls(x3 + k); h = add(h, mul(s, p)); m = add(m, mul(s, q)); }
      st(y0 + j, a); st(y0 + j + 4, b); if (r > 1) { st(y1 + j, c); st(y1 + j + 4, d); } if (r > 2) { st(y2 + j, e); st(y2 + j + 4, g); } if (r > 3) { st(y3 + j, h); st(y3 + j + 4, m); } } }
}
static void norm(const Nor *n, const f *x, int t, f *y) {
  for (int i = 0; i < t; i++, x += D, y += D) { V s = sp(0), q = sp(0); for (int j = 0; j < D; j += 4) s = add(s, ld(x + j));
    f m = (wasm_f32x4_extract_lane(s, 0) + wasm_f32x4_extract_lane(s, 1) + wasm_f32x4_extract_lane(s, 2) + wasm_f32x4_extract_lane(s, 3)) / D; V mv = sp(m);
    for (int j = 0; j < D; j += 4) { V d = wasm_f32x4_sub(ld(x + j), mv); q = add(q, mul(d, d)); }
    f v = (wasm_f32x4_extract_lane(q, 0) + wasm_f32x4_extract_lane(q, 1) + wasm_f32x4_extract_lane(q, 2) + wasm_f32x4_extract_lane(q, 3)) / D; V k = sp(1.f / __builtin_sqrtf(v + 1e-5f));
    for (int j = 0; j < D; j += 4) st(y + j, add(mul(mul(wasm_f32x4_sub(ld(x + j), mv), k), ld(n->g + j)), ld(n->b + j))); }
}
static void addto(f *x, const f *y, int n, f k) { V kv = sp(k); for (int i = 0; i < n; i += 4) st(x + i, add(ld(x + i), mul(ld(y + i), kv))); }
// o[T] += q[DK] · M[DK][T] (M xếp theo hàng, bước s)
static void rows(const f *q, const f *M, int s, int T, f *o) {
  for (int j = 0; j < T; j += 8) { V a = ld(o + j), b = ld(o + j + 4); for (int k = 0; k < DK; k++) { V x = ls(q + k); a = add(a, mul(x, ld(M + k * s + j))); b = add(b, mul(x, ld(M + k * s + j + 4))); } st(o + j, a); st(o + j + 4, b); }
}
static f *X, *Y, *Z, *Q, *KK, *VV, *P, *Pt, *Kt, *A, *PE, *R; static int cap = 0; static U base = 0;
OUT("cho") int room(int t) {   // chỗ làm việc cho tối đa t khung sau khi rút 4 lần
  if (t <= cap) return 1; if (base) top = base; else base = top; int t8 = (t + 15) & ~7; cap = 0;
  X = take(t * D * 4); Y = take((t + 4) * CP * 4); Z = take((t + 4) * F * 4); Q = take(t * D * 4); KK = take(t * D * 4); VV = take(t * D * 4); P = take(2 * t * D * 4); PE = take(2 * t * D * 4); Pt = take(D * (2 * t8 + 16) * 4); Kt = take(D * t8 * 4); A = take(t8 * 4); R = take((3 * 42 * D + 4 * 9 * D + 4 * D * 24) * 4 + t * SUB * D * 4);
  if (!R) return 0; cap = t; return 1;
}
static void row0(const f *mel, int T, int r, f *o) {   // tích chập 1: 3×3 bước 2, ra 40 ô × 176 kênh (lề 2 bên = 0)
  memset(o, 0, 42 * D * 4); if (r < 0 || r >= (T - 1) / 2 + 1) return;
  for (int q = 0; q < MEL / 2; q++) { f *y = o + (q + 1) * D; for (int c = 0; c < D; c += 4) { V s = ld(c0b + c);
      for (int a = 0; a < 3; a++) { int t = 2 * r - 1 + a; if (t < 0 || t >= T) continue; for (int b = 0; b < 3; b++) { int m = 2 * q - 1 + b; if (m < 0 || m >= MEL) continue; s = add(s, mul(sp(mel[t * MEL + m]), ld(c0 + (a * 3 + b) * D + c))); } }
      st(y + c, wasm_f32x4_max(s, sp(0))); } }
}
// mel[T][80] đã chuẩn hóa → xác suất log [t][1032] (1025 cột đầu), t = ((T-1)/2+1 - 1)/2+1
OUT("nghe") f *run(const f *mel, int T, const f *pe, int pc) {   // pe: bảng vị trí [2*pc-1][176], giữa là vị trí 0
  const int T1 = (T - 1) / 2 + 1, t = (T1 - 1) / 2 + 1; if (!room(t)) return 0;
  f *g = R + 3 * 42 * D, *y = g + 4 * 9 * D, *S = y + 4 * D * 24;
  for (int i = 0; i < t; i++) {
    if (!i) { row0(mel, T, -1, R); row0(mel, T, 0, R + 42 * D); row0(mel, T, 1, R + 2 * 42 * D); } else { memcpy(R, R + 2 * 42 * D, 42 * D * 4); row0(mel, T, 2 * i, R + 42 * D); row0(mel, T, 2 * i + 1, R + 2 * 42 * D); }
    for (int q = 0; q < SUB; q += 4) { for (int m = 0; m < 4; m++) for (int a = 0; a < 3; a++) memcpy(g + m * 9 * D + a * 3 * D, R + a * 42 * D + (2 * (q + m)) * D, 3 * D * 4);
      mm(g, 4, &sub2, y + q * D, D); }
    f *s = S + i * SUB * D; for (int c = 0; c < D; c++) for (int q = 0; q < SUB; q++) { f v = y[q * D + c]; s[c * SUB + q] = v > 0 ? v : 0; }
  }
  mm(S, t, &subo, X, D); for (int i = 0; i < t * D; i++) X[i] *= 13.266499519348145f;
  memcpy(PE, pe + (pc - t) * D, (2 * t - 1) * D * 4); const int s8 = (t + 7) & ~7, ps = 2 * t + 16; const f sc = 1.f / 6.633249759674072f;
  for (int n = 0; n < NL; n++) { Layer *l = L + n;
    norm(&l->n1, X, t, Q); mm(Q, t, &l->a1, Z, F); swish(Z, t * F); mm(Z, t, &l->a2, KK, D); addto(X, KK, t * D, .5f);
    norm(&l->na, X, t, Y); mm(Y, t, &l->q, Q, D); mm(Y, t, &l->k, KK, D); mm(Y, t, &l->v, VV, D); mm(PE, 2 * t - 1, &l->p, P, D);
    memset(Pt, 0, D * ps * 4); memset(Kt, 0, D * s8 * 4); for (int i = 0; i < 2 * t - 1; i++) for (int k = 0; k < D; k++) Pt[k * ps + i] = P[i * D + k]; for (int i = 0; i < t; i++) for (int k = 0; k < D; k++) Kt[k * s8 + i] = KK[i * D + k];
    memset(Z, 0, t * D * 4);
    for (int h = 0; h < H; h++) for (int i = 0; i < t; i++) { f qu[DK], qv[DK]; const f *q = Q + i * D + h * DK; for (int k = 0; k < DK; k++) { qu[k] = q[k] + l->u[h * DK + k]; qv[k] = q[k] + l->vv[h * DK + k]; }
      memset(A, 0, s8 * 4); rows(qu, Kt + h * DK * s8, s8, t, A); rows(qv, Pt + h * DK * ps + (t - 1 - i), ps, t, A);
      f mx = -1e30f; for (int j = 0; j < t; j++) { A[j] *= sc; if (A[j] > mx) mx = A[j]; } for (int j = t; j < s8; j++) A[j] = -1e30f;
      V sm = sp(0); for (int j = 0; j < s8; j += 4) { V e = vexp(wasm_f32x4_sub(ld(A + j), sp(mx))); st(A + j, e); } for (int j = t; j < s8; j++) A[j] = 0; for (int j = 0; j < s8; j += 4) sm = add(sm, ld(A + j));
      f iv = 1.f / (wasm_f32x4_extract_lane(sm, 0) + wasm_f32x4_extract_lane(sm, 1) + wasm_f32x4_extract_lane(sm, 2) + wasm_f32x4_extract_lane(sm, 3)); V o[DK / 4]; for (int k = 0; k < DK / 4; k++) o[k] = sp(0);
      for (int j = 0; j < t; j++) { V a = sp(A[j] * iv); const f *v = VV + j * D + h * DK; for (int k = 0; k < DK / 4; k++) o[k] = add(o[k], mul(a, ld(v + k * 4))); }
      for (int k = 0; k < DK / 4; k++) st(Z + i * D + h * DK + k * 4, o[k]); }
    mm(Z, t, &l->o, Q, D); addto(X, Q, t * D, 1.f);
    norm(&l->nc, X, t, Y); mm(Y, t, &l->c1, Z, 2 * D); for (int i = 0; i < t; i++) for (int c = 0; c < D; c += 4) st(Q + i * D + c, mul(ld(Z + i * 2 * D + c), sig(ld(Z + i * 2 * D + D + c))));
    for (int i = 0; i < t; i++) for (int c = 0; c < D; c += 8) { V a = ld(l->db + c), b = ld(l->db + c + 4); for (int k = 0; k < K; k++) { int j = i + k - K / 2; if (j < 0 || j >= t) continue; a = add(a, mul(ld(l->dw + k * D + c), ld(Q + j * D + c))); b = add(b, mul(ld(l->dw + k * D + c + 4), ld(Q + j * D + c + 4))); } st(KK + i * D + c, a); st(KK + i * D + c + 4, b); }
    swish(KK, t * D); mm(KK, t, &l->c2, Q, D); addto(X, Q, t * D, 1.f);
    norm(&l->n2, X, t, Q); mm(Q, t, &l->b1, Z, F); swish(Z, t * F); mm(Z, t, &l->b2, KK, D); addto(X, KK, t * D, .5f); norm(&l->no, X, t, Y); memcpy(X, Y, t * D * 4);
  }
  mm(X, t, &dec, Y, CP);
  for (int i = 0; i < t; i++) { f *o = Y + i * CP, mx = -1e30f; for (int j = 0; j < C; j++) if (o[j] > mx) mx = o[j]; for (int j = 0; j < C; j++) o[j] -= mx; }   // điểm so với ký hiệu mạnh nhất trong khung (0 = mạnh nhất)
  return Y;
}
