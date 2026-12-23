// D147: bộ nghe tiếng Anh chạy trên máy (v2/asr + lib-nghe.js + judge). Giọng thử: LibriSpeech (CC BY 4.0), câu "After early nightfall the yellow lamps would light up"
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { engine, resample, gate, ways, pieces } from "../../v2/js/lib-nghe.js";
import { judge, LESSONS } from "../../v2/js/lib-english.js";
const at = (f) => new URL("../../v2/" + f, import.meta.url), gz = readFileSync(at("asr/nghe-en.dat")), raw = new Uint8Array(gunzipSync(gz)), run = await engine(readFileSync(at("asr/nghe.wasm")), raw);
assert.ok(readFileSync(at("js/nghe-worker.js"), "utf8").includes(`SIZE = ${gz.length},`), "SIZE trong nghe-worker.js phải đúng số byte của nghe-en.dat, sai là máy tải lại mãi");
const wav = readFileSync(new URL("./data/en-nghe.wav", import.meta.url)), x = Float32Array.from(new Int16Array(wav.buffer.slice(wav.byteOffset + 44, wav.byteOffset + wav.length)), (v) => v / 32768), S = "After early nightfall the yellow lamps would light up.";
const hear = (t, a = x, from = 16000) => judge(t, run(resample(a, from), t.split(/\s+/))); let k = 7; const rnd = () => ((k = (k * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) - 0.5;
// chấm: đúng câu, sai 1 từ, câu khác, không nói gì, chỉ có tiếng rè
let r = hear(S); assert.deepEqual([r.pct, r.pass, r.sure, r.said], [100, true, true, "after early nightfall the yellow lamps would light up"]);
r = hear("After early nightfall the purple lamps would light up."); assert.deepEqual([r.ok.indexOf(false), r.ok.filter((o) => !o).length, r.pass, r.sure], [4, 1, true, false], "đọc khác 1 từ thì chỉ đúng từ đó");
r = hear("Do you need a screen protector?"); assert.deepEqual([r.pass, r.far], [false, true], "câu khác hẳn thì không chấm"); assert.deepEqual(hear(S, new Float32Array(48000)), { none: true });
r = hear(S, Float32Array.from({ length: 64000 }, () => rnd() * 0.1)); assert.ok(r.none || (r.far && !r.pass), "tiếng rè không được tính là đọc"); assert.deepEqual(run(new Float32Array(100), ["a"]).pts, [-20], "chạm nhầm, chưa kịp nói");
r = hear(S, x.map((v) => v / 30)); assert.equal(r.pct, 100, "nói nhỏ vẫn nghe được");
// điện thoại thu ở nhiều tần số khác nhau
for (const f of [48000, 44100, 24000]) { const n = Math.floor((x.length * f) / 16000), y = Float32Array.from({ length: n }, (_, i) => { const p = (i * 16000) / f, a = Math.floor(p); return x[a] * (1 - p + a) + (x[a + 1] || 0) * (p - a); }); assert.equal(hear(S, y, f).pct, 100, f + " Hz"); }
// biết lúc nói xong: im 1,8 giây sau câu · chưa ai nói thì chờ 7 giây · nói mãi thì cắt theo độ dài câu mẫu
const play = (a, words) => { const g = gate(16000, words); let q, i = 0; for (; i + 1365 <= a.length; i += 1365) if ((q = g(a.subarray(i, i + 1365))).end) break; return { ...q, t: i / 16000 }; };
const long = new Float32Array(16000 * 12).map(() => rnd() * 0.002); long.set(x.map((v, i) => v + long[i]), 24000); let q = play(long, 9); assert.equal(q.end, "im"); assert.ok(q.at > 1.4 && q.at < 2 && q.t > 5.8 && q.t < 7.2, JSON.stringify(q));
q = play(new Float32Array(16000 * 12).map(() => rnd() * 0.05), 9); assert.deepEqual([q.end, q.on], ["vang", false]); const more = new Float32Array(16000 * 12); for (let i = 0; i < more.length; i++) more[i] = x[i % x.length]; q = play(more, 3); assert.equal(q.end, "het"); assert.ok(q.t < 7);
// mọi chữ trong 30 bài đều có cách đọc để chấm (thêm bài có chữ số thì phải viết thành chữ)
const cut = pieces(new TextDecoder().decode(raw.subarray(13881400)).split("\n")), bad = [...new Set(LESSONS.flatMap((l) => [...(l.p || []).map((p) => p[0]), ...(l.d || []).filter((d) => d[0] === "n").map((d) => d[1])]).flatMap((s) => s.split(/\s+/)))].filter((w) => !ways(w).flatMap(cut).length);
assert.deepEqual(bad, []); assert.deepEqual([ways("don't"), ways("iPhone."), ways("twenty-five"), ways("US")], [["don't", "do not"], ["iphone", "i phone"], ["twenty five", "twentyfive"], ["us", "u s"]]);
console.log("✅ english_nghe: chấm đúng câu, đúng từ sai, tiếng ồn không được tính, dừng đúng lúc");
