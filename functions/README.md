# AI 중계 서버 (Render 2단계)

2026-12-12 사장 결정 "추천대로": 서버 **B Firebase Functions(2세대, 프로젝트 `klant-studio`)**, 한도 **월 $75·직원당 일 30건**, 유료 AI는 버튼 실행.
배포는 `.github/workflows/functions-deploy.yml`이 main에 `functions/**`가 바뀔 때만 한다(비밀값이 없으면 건너뜀). 아래 "사장님 설정"을 마치기 전에는 아무것도 배포·청구되지 않는다.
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

## 설정은 어디에 두나 (개발3팀 R5)
| 값 | 종류 | 둘 곳(배포 PR에서 확정) | 저장소에 |
|---|---|---|---|
| `OPENAI_API_KEY` | 비밀 | Secret Manager(`firebase functions:secrets:set`) | 0건 |
| `AI_RATES_USD`(요율표 JSON) | 비밀 아님, 단 실제 단가 | GitHub Actions **변수**(공개 저장소라 파일 금지) → 배포 작업이 `functions/.env.<프로젝트>`를 만들어 씀 | 0건(`.gitignore`에 `.env*`) |
| `AI_MONTH_CAP_USD`·`AI_PER_MINUTE`·`AI_PER_DAY`·`AI_GLOBAL_PER_DAY` | 한도(사장 결정 #2) | 같은 Actions 변수 → `.env` | 기본값만 코드(`index.js`, [추정] 초기 제안값) |
| `AI_PROVIDER`·`AI_MODEL`·`ALLOWED_ORIGINS` | 설정 | 같은 Actions 변수 → `.env` | 기본 `disabled` |

## 동시성 시험(실제 Firestore 트랜잭션, 에뮬레이터)
`tools/emulator-concurrency.js` — 사용법은 파일 머리. 다른 uid 20건 동시(상한 = 5건 몫)와 같은 uid 5건 동시를 돌려 상한 초과 0건, 같은 uid 공급사 호출 동시 최대 1건을 확인한다. 루트 `npm test`에는 들어가지 않는다(Java·firebase-tools 필요).

## 사장님 설정 (클릭 순서, 11단계)
> 링크는 프로젝트 `klant-studio`로 바로 열립니다. 역할·주소 중 [확인 필요]는 공식 문서(firebase.google.com, docs.cloud.google.com)가 이 작업 환경에서 막혀 원문을 못 본 항목입니다(근거: firebase-tools 15.39 소스).

**A. 요금제·예산**
1. Blaze 전환: https://console.firebase.google.com/project/klant-studio/usage/details → **요금제 수정(Modify plan)** → **Blaze** → 결제 계정 연결(카드).
2. 예산 알림 $75: https://console.cloud.google.com/billing/budgets?project=klant-studio → **예산 만들기** → 이름 `KLANT AI` · 범위: 프로젝트 `klant-studio` · 금액 **월 $75** · 알림 50%·90%·100% → **완료**.
   예산 알림은 메일만 보내고 **자동으로 막지 않습니다**. 실제 상한은 중계 서버의 월 $75 카운터와 OpenAI 쪽 월 한도(3번)입니다.

**B. API와 OpenAI 키**
3. OpenAI: platform.openai.com에서 이 용도 전용 **프로젝트 키**를 만들고, 그 프로젝트의 **월 사용 한도(hard limit) $75**를 겁니다. 키는 4번에만 붙여 넣고 어디에도 적지 않습니다.
4. 키 저장(Secret Manager): https://console.cloud.google.com/security/secret-manager/create?project=klant-studio → 이름 **`OPENAI_API_KEY`** · 비밀 값에 키 붙여넣기 → **보안 비밀 만들기**. (API를 켜라는 안내가 나오면 **사용** 누름)
5. 필요한 API 한 번에 켜기: https://console.cloud.google.com/flows/enableapi?apiid=cloudfunctions.googleapis.com,cloudbuild.googleapis.com,artifactregistry.googleapis.com,run.googleapis.com,eventarc.googleapis.com,pubsub.googleapis.com,secretmanager.googleapis.com,iam.googleapis.com,cloudresourcemanager.googleapis.com&project=klant-studio → **다음 → 사용 설정**.

**C. 배포용 서비스 계정(GitHub Actions가 씀)**
6. 만들기: https://console.cloud.google.com/iam-admin/serviceaccounts/create?project=klant-studio → 이름 `github-deploy-ai-relay` → **만들고 계속하기** → 아래 역할을 하나씩 **다른 역할 추가** → **완료**.
   | 역할(콘솔 표시 이름) | 역할 ID | 왜 |
   |---|---|---|
   | Cloud Functions 관리자 (Cloud Functions Admin) | `roles/cloudfunctions.admin` | 함수 만들기·고치기, 공개 호출(invoker) 설정 |
   | 서비스 계정 사용자 (Service Account User) | `roles/iam.serviceAccountUser` | 함수 실행 계정으로 배포(actAs) |
   | Firebase 뷰어 (Firebase Viewer) | `roles/firebase.viewer` | firebase-tools가 먼저 확인하는 `firebase.projects.get` |
   | Secret Manager 관리자 (Secret Manager Admin) | `roles/secretmanager.admin` | 배포가 실행 계정에 `OPENAI_API_KEY` 읽기 권한(secretAccessor)을 붙임 |
   | 서비스 사용량 소비자 (Service Usage Consumer) | `roles/serviceusage.serviceUsageConsumer` | 5번 API가 켜졌는지 확인 |
   | Artifact Registry 관리자 (Artifact Registry Administrator) | `roles/artifactregistry.admin` | 빌드 이미지 정리 정책 설정 [확인 필요: 없으면 경고만일 수 있음] |
   [확인 필요] 위 6개는 firebase-tools 15.39가 배포 중 확인하는 권한(소스 `requirePermissions.js`, `deploy/functions/checkIam.js`, `ensure.js`)에서 고른 최소 묶음입니다. 첫 배포가 권한 오류를 내면 오류에 나온 권한 이름을 개발2팀에 알려 주세요.
7. JSON 키: 서비스 계정 목록에서 `github-deploy-ai-relay` 클릭 → **키 → 키 추가 → 새 키 만들기 → JSON → 만들기**(파일이 내려받아짐). 조직 정책으로 키 만들기가 막혀 있으면 알려 주세요(다른 방식: Workload Identity).
8. GitHub 비밀값: https://github.com/js880621-svg/klant-studio/settings/secrets/actions/new → Name **`FIREBASE_SERVICE_ACCOUNT`** · Secret에 7번 JSON 파일 내용 전체 붙여넣기 → **Add secret**. 그 뒤 내려받은 JSON 파일은 지웁니다.

**D. 켜기**
9. 설정 값(비밀 아님): https://github.com/js880621-svg/klant-studio/settings/variables/actions → **New repository variable**로 `AI_PROVIDER`=`openai`, `AI_MODEL`, `AI_RATES_USD`(요율표 JSON — 개발2팀·AI팀이 공식 가격표 확인 뒤 값을 드림). 한도는 기본값(월 75·일 30) 그대로면 넣지 않아도 됩니다. **`AI_PROVIDER`를 넣기 전에는 배포돼도 생성 요청이 "점검 중"으로 끝나 비용 0.**
10. 배포: https://github.com/js880621-svg/klant-studio/actions/workflows/functions-deploy.yml → **Run workflow**(또는 functions를 바꾼 PR이 합쳐질 때 자동). 끝나면 요약에 함수 주소가 나옵니다(예상 형식 `https://asia-northeast3-klant-studio.cloudfunctions.net/aiRelay` [확인 필요]).
11. 중계 주소를 앱에 넣기: 개발2팀이 저장소 루트 **`ai-config.json`**에 `{"relay": "<10번 주소>"}`를 넣는 PR을 올립니다(`tools/build.js`가 운영 빌드에만 `window.KLANT_AI_RELAY`로 넣음, 미리보기판에는 안 넣음). 사장님은 그 PR을 합치기만 합니다. 이때부터 Render → AI 수정의 실행 버튼이 켜집니다.

**미리보기 분리(AI 켜기 전, 사장 결정)**: 무료 GitHub 조직 만들기 → 그 조직에 `studio-preview-part1` 저장소(Pages 켬) → klant-studio 저장소 변수 **`PREVIEW_REPO`** = `<조직>/studio-preview-part1` → 비밀값 `PREVIEW_TOKEN`을 그 저장소 쓰기 권한 토큰으로 교체(4단계).

**지역:** 기본 `asia-northeast3`(서울). firebase-tools 15.39의 2세대 지역 표(`pricing.js V2_REGION_TO_TIER`, 2등급·최대 CPU 4)와 firebase-functions `SUPPORTED_REGIONS`에 들어 있음을 확인. 공식 문서 원문은 접근 차단으로 미확인. 배포가 지역 오류로 실패하면 저장소 변수 `AI_REGION`=`asia-northeast1`(도쿄).
