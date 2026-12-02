# SUPER APP 351 — V3 preview

- URL: https://dohung712.github.io/baocao/v3/
- V2 remains at /baocao/v2/. V3 imports the existing frontend modules and uses the same Supabase session, database and RLS.
- No SQL migrations or Edge Function changes. This is not a sandbox: approved submissions, assignments and other V2 actions write real data.
- Manager/owner opens Điều hành; employee retains Hôm nay. The dashboard uses accepted BI snapshots, daily employee revenue reports, media reports and existing jobs.
- Create a Fanpage assignment from the dashboard, review the prefilled Giao việc form, choose staff, keep photo proof, confirm. Use a distinct title per post; the report groups by title and deadline. Employees submit in Hôm nay with screenshots and a note such as "Số nhóm: 5". Group count is self-reported, not Facebook verification. Excused tasks excluded. Completed tasks without a photo are not counted.
- Use the existing camera button to capture the dashboard, or copy the Fanpage report into LINE/Telegram. LINE reports require the Admin configuration below; Facebook verification remains advisory.
- V3 has a separate service worker/PWA scope. Do not enable push on both V2 and V3 on the same device if you want to avoid duplicate notifications. Existing V2 push and Telegram schedules unchanged.
- OTP email redirects to the existing V2 page; same-origin authentication lets you reopen V3. V3 reuses V2 storage for preferences and login.
- Check: node v3/tests/share-summary.test.mjs. Full browser + database test needs an authorized test environment. Private guide content is maintained outside this repo; add a V3 preview guide card before a broader rollout.

## AI / LINE (V3)
Admin: Điều hành → AI & LINE. Bật AI tự động (opt-in) hoặc đọc từng lượt nộp. AI sử dụng ảnh minh chứng thật và Gemini hiện có; không thay điểm/sao. LINE: tạo Messaging API channel, nhập token + channel secret qua form Admin, dán webhook URL vào LINE Developers, bật Use webhook/cho phép tham gia nhóm; mời bot vào nhóm QL và gửi lệnh /noi được tạo. Bật lịch 22:30 hoặc chỉnh giờ. Chỉ nhóm QL liên kết nhận số liệu toàn siêu thị. /fanpage /doanhthu /thidua /help. Chưa có token thật thì không gửi LINE. Không ghi khóa vào repository/log. Cron độc lập 5 phút, giới hạn mỗi lượt một việc, tối đa 3 lần thử. AI không xác minh trực tiếp trên Facebook.\n