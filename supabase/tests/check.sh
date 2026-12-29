#!/bin/bash
# Kiểm tra nhanh toàn bộ trước khi push:  bash supabase/tests/check.sh        (≈1 phút)
#                                        bash supabase/tests/check.sh --ui   (thêm kiểm thử giao diện Playwright)
set -e
cd "$(dirname "$0")"
D=/var/lib/postgresql/pgtest
if [ ! -f $D/data/PG_VERSION ]; then   # máy mới: tạo cụm Postgres thử nghiệm
  mkdir -p $D/data && chown -R postgres $D
  su postgres -c "/usr/lib/postgresql/16/bin/initdb -D $D/data -A trust -U postgres" >/dev/null
fi
echo "▶ JS syntax";  for f in ../../v2/js/*.js ../../v2/js/pages/*.js; do node --check "$f"; done
echo "▶ DB dựng lại + migrations"; bash reset_local.sh 2>&1 | grep -E "ERROR|ready" || true
echo "▶ So với luật bản cũ"; node compare_legacy.mjs | tail -1
P="psql -h /tmp -p 5433 -U postgres -d t1 -q -v ON_ERROR_STOP=1"
for t in month_rev_test.sql busy_why_test.sql star_auto_test.sql rls_test.sql modules_test.sql scoring_test.sql x3_test.sql hot_test.sql tiktok_test.sql fund_test.sql tasks_test.sql zones_test.sql cum_test.sql todo_test.sql rank_test.sql flyer_test.sql flyer_area_test.sql commit_test.sql remind_test.sql combo_test.sql vscn_test.sql greview_test.sql english_test.sql lock_rank_test.sql staff_lock_test.sql day_report_test.sql media_day_test.sql; do
  if $P -f $t > /tmp/$t.out 2>&1; then echo "  ✓ $t"; else echo "  ✗ $t"; tail -5 /tmp/$t.out; exit 1; fi
done
echo "▶ Khuôn tóm tắt công việc (AI)"; node --experimental-strip-types --no-warnings ai_summary_test.mjs
echo "▶ Cam kết hằng ngày + 3 tin mỗi ca (D126)"; node --experimental-strip-types --no-warnings day_plan_test.mjs
echo "▶ Lượt đề xuất cam kết sáng (D151)"; node --experimental-strip-types --no-warnings day_tick_test.mjs
echo "▶ Tiếng Anh Topzone: 30 bài, chấm, ra đề (D139)"; node --experimental-strip-types --no-warnings english_lib_test.mjs; node --no-warnings english_hear_test.mjs; node --no-warnings english_nghe_test.mjs; node --no-warnings english_mic_test.mjs
echo "▶ Theo dõi 7 / 10 / 15 ngày, đầu tháng (D151, D158)"; node --no-warnings streak_test.mjs
echo "▶ Ảnh BI đọc sẵn + bản tin Gmail sáng (D127)"; node --experimental-strip-types --no-warnings morning_test.mjs
echo "▶ Trang Sức khỏe (D128)"; node health_test.mjs
echo "▶ Báo cáo cuối ngày (D157)"; node day_report_test.mjs; node months_test.mjs; node star_auto_test.mjs; node busy_why_test.mjs
echo "▶ sw.js mở lại tool cũ 1 lần (D149)"; node sw_test.mjs
echo "▶ Nút Tải 5 ảnh (D134)"; node --experimental-strip-types --no-warnings export_test.mjs
echo "▶ 5 ảnh sáng qua Telegram (D135)"; node --experimental-strip-types --no-warnings pics_test.mjs
echo "▶ Đánh giá Google (D137)"; node --experimental-strip-types --no-warnings greview_test.mjs
echo "▶ Tờ rơi theo khu (D166)"; node flyer_lib_test.mjs
echo "▶ Truyền thông hằng ngày (D167)"; node --experimental-strip-types --no-warnings media_test.mjs
echo "▶ Cột Gộp vào (D122)"; node combo_parse_test.mjs | tail -1
echo "▶ Bản tin nhanh số BI (Agent Số liệu trực tiếp)"; node bi_brief_test.mjs | tail -1
echo "▶ Chép quỹ cũ (dữ liệu giả)"; node import_quy_test.mjs | head -1
if [ "$1" = "--ui" ]; then
  echo "▶ Giao diện"; cd ui; pkill -f "node server.mjs" || true; (node server.mjs > /tmp/uiserver.log 2>&1 &); sleep 1
  for r in run3.mjs run4.mjs run5.mjs run6.mjs run7.mjs run8.mjs run9.mjs run10.mjs run11.mjs run12.mjs run13.mjs run14.mjs run15.mjs run16.mjs run17.mjs run18.mjs run19.mjs run20.mjs run21.mjs run22.mjs run23.mjs run24.mjs run25.mjs run26.mjs run28.mjs run29.mjs mobile.mjs; do timeout 240 node --experimental-strip-types --no-warnings $r 2>&1 | grep -E "error|ERROR|Timeout|toast|no browser|overflow|ảnh" | head -8; done
fi
echo "✅ OK"
