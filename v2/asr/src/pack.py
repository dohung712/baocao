# Đóng gói mô hình nghe tiếng Anh: NVIDIA NeMo stt_en_conformer_ctc_small (CC BY 4.0) → 1 file đúng thứ tự mà nghe.c đọc, cuối file là 1024 mảnh từ, nén gzip.
#   python pack.py model.onnx tokens.txt ../nghe-en.dat      (2 file đầu lấy ở huggingface.co/csukuangfj/sherpa-onnx-nemo-ctc-en-conformer-small)
#   Ma trận lớn lưu số nguyên -15..15, mỗi cột đầu ra 1 hệ số (đo trên giọng người Việt: chính xác như bản gốc, tải 8,7 MB thay vì 12,7). Bias, chuẩn hóa giữ 32 bit. Gộp batch norm vào tích chập.
import sys, gzip, numpy as np, onnx
from onnx import numpy_helper as nh
g = onnx.load(sys.argv[1]).graph; W = {t.name: nh.to_array(t) for t in g.initializer}; N = {n.name: n for n in g.node}; out = []; stat = [0, 0]; TOP = 15
def f32(a, shape): a = np.asarray(a, np.float32); assert a.shape == shape, (a.shape, shape); out.append(a.tobytes()); stat[0] += a.size
def mat(a, shape):   # [vào][ra]
    a = np.asarray(a, np.float32); assert a.shape == shape, (a.shape, shape); s = np.abs(a).max(0) / TOP; s[s == 0] = 1; out.append(s.astype(np.float32).tobytes()); out.append(np.clip(np.round(a / s), -TOP, TOP).astype(np.int8).tobytes()); stat[1] += a.size
lin = lambda name: next(W[i] for i in N[name + "/MatMul"].input if i in W)
D, F, C = 176, 704, 1025; E = "encoder."
c0, c2 = W[E + "pre_encode.conv.0.weight"], W[E + "pre_encode.conv.2.weight"]
f32(c0.transpose(2, 3, 1, 0).reshape(9, D), (9, D)); f32(W[E + "pre_encode.conv.0.bias"], (D,))
mat(c2.transpose(2, 3, 1, 0).reshape(9 * D, D), (9 * D, D)); f32(W[E + "pre_encode.conv.2.bias"], (D,))
mat(lin("/pre_encode/out"), (20 * D, D)); f32(W[E + "pre_encode.out.bias"], (D,))
for i in range(16):
    L, P = f"/layers.{i}/", E + f"layers.{i}."; norm = lambda k: (f32(W[P + k + ".mod.weight"], (D,)), f32(W[P + k + ".mod.bias"], (D,)))
    ff = lambda k: (mat(lin(L + k + "/linear1"), (D, F)), f32(W[P + k + ".linear1.bias"], (F,)), mat(lin(L + k + "/linear2"), (F, D)), f32(W[P + k + ".linear2.bias"], (D,)))
    norm("norm_feed_forward1"); ff("feed_forward1"); norm("norm_self_att")
    for k in "qkv": mat(lin(L + "self_attn/linear_" + k), (D, D)); f32(W[P + f"self_attn.linear_{k}.bias"], (D,))
    mat(lin(L + "self_attn/linear_pos"), (D, D)); f32(W[P + "self_attn.pos_bias_u"].reshape(D), (D,)); f32(W[P + "self_attn.pos_bias_v"].reshape(D), (D,))
    mat(lin(L + "self_attn/linear_out"), (D, D)); f32(W[P + "self_attn.linear_out.bias"], (D,)); norm("norm_conv")
    c = P + "conv."; mat(W[c + "pointwise_conv1.weight"][:, :, 0].T, (D, 2 * D)); f32(W[c + "pointwise_conv1.bias"], (2 * D,))
    bn = N[L + "conv/batch_norm/BatchNormalization"]; eps = [a.f for a in bn.attribute if a.name == "epsilon"][0]; s = W[c + "batch_norm.mod.weight"] / np.sqrt(W[c + "batch_norm.mod.running_var"] + eps)
    f32((W[c + "depthwise_conv.weight"][:, 0, :] * s[:, None]).T, (31, D)); f32(W[c + "depthwise_conv.bias"] * s + W[c + "batch_norm.mod.bias"] - W[c + "batch_norm.mod.running_mean"] * s, (D,))
    mat(W[c + "pointwise_conv2.weight"][:, :, 0].T, (D, D)); f32(W[c + "pointwise_conv2.bias"], (D,)); norm("norm_feed_forward2"); ff("feed_forward2"); norm("norm_out")
mat(W["decoder.decoder_layers.0.weight"][:, :, 0].T, (D, C)); f32(W["decoder.decoder_layers.0.bias"], (C,))
tok = [l.rsplit(" ", 1)[0] for l in open(sys.argv[2], encoding="utf-8").read().rstrip("\n").split("\n")][:C - 1]; assert len(tok) == C - 1
raw = b"".join(out); b = gzip.compress(raw + "\n".join(tok).encode("utf-8"), 9, mtime=0); open(sys.argv[3], "wb").write(b); print(len(raw), "byte trọng số,", len(b), "byte sau khi nén")
