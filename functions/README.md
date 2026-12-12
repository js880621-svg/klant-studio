# AI 중계 서버 골격 (Render 2단계)

비용 0 부분만 들어 있다: **배포·계정·키·유료 호출 없음**(사장 결정 전). 서버 방식은 추천안 B(Firebase Functions 2세대)를 **가정**했다.
계약: 마스터 저장소 `work/web-ai/relay-api-contract-2026-12-12.md` (엔드포인트·인증·한도·오류 코드).

| 파일 | 역할 |
|---|---|
| `relay-core.js` | 요청 처리 전부(순수, 의존성 없음): 출처·토큰·역할·multipart·입력 검사·한도/예산 예약·제공자 호출·정산·작업 보관·로그 항목. Worker로 바꿔도 그대로 쓴다 |
| `firestore-store.js` | 한도·예산 카운터의 Firestore 트랜잭션 판(`ai_usage/global`, `ai_usage/global/users/{uid}`) — 규칙에 match가 없어 브라우저는 못 읽고 못 쓴다 |
| `providers/disabled.js` | 기본 제공자(아무 데도 안 부름). `AI_PROVIDER`를 바꾸지 않으면 생성 요청은 503 `maintenance` |
| `providers/openai.js` | OpenAI 이미지 편집 초안 — **한 번도 실제 호출하지 않음**, 필드·응답 [확인 필요] |
| `index.js` | Functions 어댑터(`aiRelay`, 서울 지역 가정), 비밀값 `OPENAI_API_KEY`는 Secret Manager에서만 |

- 역할 판별은 `firestore.rules`의 `isMember()`(첫 관리자 또는 `users/{uid}.active == true`)와 같다.
- 요율표(`AI_RATES_USD`)는 코드·저장소에 넣지 않는다. 없으면 견적·생성 모두 503 `maintenance`.
- 로그는 uid 해시·엔드포인트·상태·크기·소요·비용·공급사 요청 id만. 이미지·마스크·프롬프트·camHint·parts·clientRef는 남기지 않는다.
- 시험: 저장소 루트에서 `npm test` (`tests/ai-relay.test.js`, 가짜 제공자). 이 폴더의 의존성은 시험에 필요 없다.
- 배포(사장 결정 뒤): Blaze 전환 → `firebase functions:secrets:set OPENAI_API_KEY` → `.env`에 비밀이 아닌 설정 → `firebase deploy --only functions`(Actions). 지금은 하지 않는다.

## 설정은 어디에 두나 (개발3팀 R5)
| 값 | 종류 | 둘 곳(배포 PR에서 확정) | 저장소에 |
|---|---|---|---|
| `OPENAI_API_KEY` | 비밀 | Secret Manager(`firebase functions:secrets:set`) | 0건 |
| `AI_RATES_USD`(요율표 JSON) | 비밀 아님, 단 실제 단가 | GitHub Actions **변수**(공개 저장소라 파일 금지) → 배포 작업이 `functions/.env.<프로젝트>`를 만들어 씀 | 0건(`.gitignore`에 `.env*`) |
| `AI_MONTH_CAP_USD`·`AI_PER_MINUTE`·`AI_PER_DAY`·`AI_GLOBAL_PER_DAY` | 한도(사장 결정 #2) | 같은 Actions 변수 → `.env` | 기본값만 코드(`index.js`, [추정] 초기 제안값) |
| `AI_PROVIDER`·`AI_MODEL`·`ALLOWED_ORIGINS` | 설정 | 같은 Actions 변수 → `.env` | 기본 `disabled` |

## 동시성 시험(실제 Firestore 트랜잭션, 에뮬레이터)
`tools/emulator-concurrency.js` — 사용법은 파일 머리. 다른 uid 20건 동시(상한 = 5건 몫)와 같은 uid 5건 동시를 돌려 상한 초과 0건, 같은 uid 공급사 호출 동시 최대 1건을 확인한다. 루트 `npm test`에는 들어가지 않는다(Java·firebase-tools 필요).
