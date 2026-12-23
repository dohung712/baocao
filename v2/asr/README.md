# Bộ nghe tiếng Anh chạy trên máy nhân viên (D147)

Dùng cho phần nói ở tab Tiếng Anh. Tiếng nói được chấm ngay trên điện thoại, không gửi đi đâu, không lưu lại.

**Vì sao có:** iPhone iOS 27 chỉ nhận giọng nói được ở lần bấm đầu tiên, các lần sau máy không nghe gì nữa ([WebKit 321436](https://bugs.webkit.org/show_bug.cgi?id=321436)). Nhân viên đọc đúng vẫn bị báo sai.

| File | Là gì |
|---|---|
| `nghe-en.dat` | trọng số mô hình + 1024 mảnh từ, nén gzip, 8,7 MB. Máy tải 1 lần rồi cất trong Cache Storage `v2-nghe-<V>` |
| `nghe.wasm` | chương trình chạy mô hình, 34 KB, cần khoảng 72 MB bộ nhớ, 1 luồng, WebAssembly SIMD |
| `src/nghe.c`, `src/pack.py` | mã nguồn để dựng lại 2 file trên |

Phần nối với trang: `js/lib-nghe.js` (tính toán, không đụng màn hình), `js/nghe-worker.js` (tải, chạy ở luồng riêng), `js/nghe.js` (micro, tự biết lúc nói xong), `judge` trong `js/lib-english.js` (mức chấm).

## Cách chấm
Máy đã biết câu mẫu nên không cần đoán nhân viên nói gì, chỉ dò xem từng chữ của câu mẫu có trong tiếng nói không. Cách này chịu được giọng Việt tốt hơn nhiều so với chép lại lời nói rồi so chữ.
- Từng chữ có điểm từ 0 (nghe rõ) xuống âm. Trên −7 là đúng.
- Trung bình cả câu dưới −4,7 và dưới 35% số chữ nghe rõ thì coi là chưa nói, nói câu khác hoặc chỉ có tiếng ồn: không chấm.

## Số đo (23/12/2026, đúng 2 file này)
| Thử với | Từ nhận đúng | Câu đạt (từ 60%) |
|---|---|---|
| Người Việt đọc câu tiếng Anh ([L2-ARCTIC](https://psi.engr.tamu.edu/l2-arctic-corpus/)) | 98,6% | 112/112 |
| Như trên, xung quanh 6 người nói chuyện, ồn 10 dB | 98,2% | 110/112 |
| Như trên, rất ồn 5 dB | 97,6% | 111/112 |
| Người Việt nói chuyện tự nhiên, nói nhanh, nuốt chữ ([EdAcc](https://huggingface.co/datasets/edinburghcstr/edacc)) | 87,1% | 274/336 |
| 288 câu trong 30 bài, 2 giọng máy | 99,7% | 575/576 |
| Đọc sai 1 từ | từ sai vẫn bị nhận là đúng: 4,5% | |
| Đọc câu khác hẳn | | 0/112 |
| Không ai đọc, chỉ có 6 người nói chuyện xung quanh | | 8/112 |
| Không ai đọc, chỉ có tiếng rè | | 0/112 |

Các bản ghi âm để thử không để trong kho mã. Chưa đo được trên iPhone thật.

## Dựng lại
```bash
# model.onnx và tokens.txt: huggingface.co/csukuangfj/sherpa-onnx-nemo-ctc-en-conformer-small
python src/pack.py model.onnx tokens.txt nghe-en.dat
clang -O3 --target=wasm32 -msimd128 -ffast-math -ffreestanding -nostdlib -Wl,--no-entry -Wl,-z,stack-size=65536 -Wl,--strip-all -o nghe.wasm src/nghe.c
```
Đổi 1 trong 2 file thì tăng `V` và sửa `SIZE` trong `js/nghe-worker.js`, rồi chạy `node supabase/tests/english_nghe_test.mjs`.

## Nguồn và giấy phép
Mô hình: [stt_en_conformer_ctc_small](https://huggingface.co/nvidia/stt_en_conformer_ctc_small) của NVIDIA NeMo, giấy phép [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), bản xuất ONNX của [csukuangfj / sherpa-onnx](https://huggingface.co/csukuangfj/sherpa-onnx-nemo-ctc-en-conformer-small). Đã thay đổi: rút trọng số về số nguyên từ −15 đến 15 theo từng cột, gộp batch norm, đóng gói lại, chạy bằng chương trình tự viết.
Giọng thử trong `supabase/tests/data/en-nghe.wav`: LibriSpeech, CC BY 4.0, cắt lấy 3,2 giây đầu.
