# AI 중계 서버 골격 (Render 2단계) — 작업 중

비용 0 부분만: 배포·계정·키·유료 호출 없음(사장 결정 전). 서버 방식은 추천안 B(Firebase Functions 2세대)를 **가정**한다.
요청 처리 로직은 `relay-core.js`(순수 함수)에 두어 Cloudflare Worker로 바꿀 때 어댑터만 갈아 끼운다.
계약: 마스터 저장소 `work/web-ai/relay-api-contract-2026-12-12.md`.
