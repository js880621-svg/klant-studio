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
| `OPENAI_API_KEY` | 비밀 | Secret Manager(사장님 설정 4번) | 0건 |
| `AI_RATES_USD`(요율표 JSON) | 비밀 아님, 단 실제 단가 | GitHub Environment `production` **변수**(공개 저장소라 파일 금지) → 배포 작업이 `functions/.env.<프로젝트>`를 만들어 씀 | 0건(`.gitignore`에 `.env*`) |
| `AI_MONTH_CAP_USD`·`AI_PER_MINUTE`·`AI_PER_DAY`·`AI_GLOBAL_PER_DAY` | 한도(사장 결정 #2) | 같은 `production` 변수 → `.env` | 기본값만 코드(`index.js`, [추정] 초기 제안값) |
| `AI_PROVIDER`·`AI_MODEL`·`ALLOWED_ORIGINS` | 설정 | 같은 `production` 변수 → `.env` | 기본 `disabled` |

## 동시성 시험(실제 Firestore 트랜잭션, 에뮬레이터)
`tools/emulator-concurrency.js` — 사용법은 파일 머리. 다른 uid 20건 동시(상한 = 5건 몫)와 같은 uid 5건 동시를 돌려 상한 초과 0건, 같은 uid 공급사 호출 동시 최대 1건을 확인한다. 루트 `npm test`에는 들어가지 않는다(Java·firebase-tools 필요).

## 사장님 설정 (클릭 순서, 10단계 + 선택 1)
> 링크는 프로젝트 `klant-studio`로 바로 열립니다. [확인 필요]는 공식 문서(firebase.google.com, docs.cloud.google.com)가 이 작업 환경에서 막혀 원문을 못 본 항목입니다(근거: firebase-tools 15.39.0 소스).
> 개발3팀 재검토 N1·N2 반영: **JSON 키를 만들지 않습니다**(Workload Identity), 배포 계정에는 비밀 값을 읽는 권한이 없습니다.

**A. 요금제·예산**
1. Blaze 전환: https://console.firebase.google.com/project/klant-studio/usage/details → **요금제 수정(Modify plan)** → **Blaze** → 결제 계정 연결(카드).
2. 예산 알림 $75: https://console.cloud.google.com/billing/budgets?project=klant-studio → **예산 만들기** → 이름 `KLANT AI` · 범위: 프로젝트 `klant-studio` · 금액 **월 $75** · 알림 50%·90%·100% → **완료**.
   예산 알림은 메일만 보내고 **자동으로 막지 않습니다**. 실제 상한은 중계 서버의 월 $75 카운터와 OpenAI 쪽 월 한도(3번)입니다.

**B. API와 OpenAI 키**
3. OpenAI: platform.openai.com에서 이 용도 전용 **프로젝트 키**를 만들고, 그 프로젝트의 **월 사용 한도(hard limit) $75**를 겁니다. 키는 4번에만 붙여 넣고 어디에도 적지 않습니다.
4. 키 저장(Secret Manager): https://console.cloud.google.com/security/secret-manager/create?project=klant-studio → 이름 **`OPENAI_API_KEY`** · 비밀 값에 키 붙여넣기 → **보안 비밀 만들기**. (API를 켜라는 안내가 나오면 **사용** 누름)
5. 필요한 API 한 번에 켜기: https://console.cloud.google.com/flows/enableapi?apiid=cloudfunctions.googleapis.com,cloudbuild.googleapis.com,artifactregistry.googleapis.com,run.googleapis.com,eventarc.googleapis.com,pubsub.googleapis.com,secretmanager.googleapis.com,iam.googleapis.com,iamcredentials.googleapis.com,sts.googleapis.com,cloudresourcemanager.googleapis.com&project=klant-studio → **다음 → 사용 설정**.

**C. 계정과 GitHub 연동 (붙여넣기 한 번)**
6. Cloud Shell 열기: https://console.cloud.google.com/home/dashboard?project=klant-studio&cloudshell=true → 아래 상자를 통째로 붙여 넣고 Enter(1–2분). 마지막 두 줄(`GCP_WIF_PROVIDER=…`, `GCP_DEPLOY_SA=…`)을 8번에서 씁니다(비밀 아님).
   - **다시 실행:** 중간에 멈췄거나(권한·API 안내 등) 이 문서의 상자가 바뀌었으면 같은 상자를 그대로 다시 붙여 넣으면 됩니다. 이미 만든 것은 건너뛰고, GitHub 연동 조건은 최신으로 고칩니다.
   - **키를 만들지 않습니다(원칙):** 실행 계정 `ai-relay-runtime`과 배포 계정 `github-deploy-ai-relay` 모두 **JSON 키를 만들지 않습니다**. 콘솔에서 "키 추가"를 누르지 마세요. 함수는 실행 계정으로 돌고(키 불필요), GitHub은 Workload Identity로 들어옵니다. 키가 하나라도 있으면 그 파일만으로 운영 함수·Firestore에 접근할 수 있게 됩니다. 실수 방지로 조직 정책 `iam.disableServiceAccountKeyCreation`을 켜 둘 수 있습니다(조직이 있을 때, 선택).
```bash
# 다시 붙여 넣어도 된다(멱등): 이미 있는 계정·풀은 만들지 않고, 공급자 조건은 최신으로 고치며, 권한 추가는 같은 것을 두 번 넣어도 하나로 남는다.
PROJECT=klant-studio
REPO=js880621-svg/klant-studio
REPO_ID=1490810883   # GitHub 저장소 숫자 id(GET /repos/js880621-svg/klant-studio → id). 저장소 이름이 바뀌거나 같은 이름으로 다시 만들어져도 이 id는 따라가지 않는다
gcloud config set project "$PROJECT"
NUM=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
# 1) 실행 계정(함수가 이 계정으로 돈다): Firestore 읽기·쓰기, 로그인 토큰 폐기 확인, OpenAI 키 읽기(이 비밀값 하나만)
RUN="ai-relay-runtime@$PROJECT.iam.gserviceaccount.com"
gcloud iam service-accounts describe "$RUN" >/dev/null 2>&1 || gcloud iam service-accounts create ai-relay-runtime --display-name="AI relay runtime"
gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$RUN" --role=roles/datastore.user --condition=None
gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$RUN" --role=roles/firebaseauth.viewer --condition=None
gcloud secrets add-iam-policy-binding OPENAI_API_KEY --member="serviceAccount:$RUN" --role=roles/secretmanager.secretAccessor
# 2) 배포 계정(GitHub Actions가 씀, 키 파일 없음)
DEP="github-deploy-ai-relay@$PROJECT.iam.gserviceaccount.com"
gcloud iam service-accounts describe "$DEP" >/dev/null 2>&1 || gcloud iam service-accounts create github-deploy-ai-relay --display-name="GitHub deploy AI relay"
for R in roles/cloudfunctions.admin roles/firebase.viewer roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$DEP" --role="$R" --condition=None
done
gcloud iam service-accounts add-iam-policy-binding "$RUN" --member="serviceAccount:$DEP" --role=roles/iam.serviceAccountUser
gcloud secrets add-iam-policy-binding OPENAI_API_KEY --member="serviceAccount:$DEP" --role=roles/secretmanager.viewer
# 3) GitHub 연동(Workload Identity): 이 저장소(숫자 id)의 main 가지에서, GitHub 환경 production으로 돈 작업만 배포 계정이 될 수 있다
gcloud iam workload-identity-pools describe github --location=global >/dev/null 2>&1 || gcloud iam workload-identity-pools create github --location=global --display-name="GitHub"
MAP="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.repository_id=assertion.repository_id,attribute.ref=assertion.ref,attribute.environment=assertion.environment"
COND="assertion.repository_id=='$REPO_ID' && assertion.repository=='$REPO' && assertion.ref=='refs/heads/main' && assertion.environment=='production'"
if gcloud iam workload-identity-pools providers describe klant-studio --location=global --workload-identity-pool=github >/dev/null 2>&1; then
  gcloud iam workload-identity-pools providers update-oidc klant-studio --location=global --workload-identity-pool=github --attribute-mapping="$MAP" --attribute-condition="$COND"
else
  gcloud iam workload-identity-pools providers create-oidc klant-studio --location=global --workload-identity-pool=github \
    --issuer-uri="https://token.actions.githubusercontent.com" --attribute-mapping="$MAP" --attribute-condition="$COND"
fi
gcloud iam service-accounts add-iam-policy-binding "$DEP" --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$NUM/locations/global/workloadIdentityPools/github/attribute.repository_id/$REPO_ID"
# 예전 판(저장소 이름 기준) 연결이 있으면 지운다 — 없으면 오류를 무시
gcloud iam service-accounts remove-iam-policy-binding "$DEP" --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$NUM/locations/global/workloadIdentityPools/github/attribute.repository/$REPO" >/dev/null 2>&1 || true
echo "GCP_WIF_PROVIDER=projects/$NUM/locations/global/workloadIdentityPools/github/providers/klant-studio"
echo "GCP_DEPLOY_SA=$DEP"
```
   | 계정 | 권한 | 범위 | 왜 |
   |---|---|---|---|
   | 실행 `ai-relay-runtime` | Cloud Datastore 사용자 `roles/datastore.user` | 프로젝트 | 한도 카운터·역할 문서 |
   | 〃 | Firebase Authentication 뷰어 `roles/firebaseauth.viewer` | 프로젝트 | `verifyIdToken(…, true)`의 토큰 폐기 확인 [확인 필요] |
   | 〃 | 보안 비밀 접근자 `roles/secretmanager.secretAccessor` | **비밀값 `OPENAI_API_KEY` 하나** | 키 읽기 |
   | 배포 `github-deploy-ai-relay` | Cloud Functions 관리자 `roles/cloudfunctions.admin` | 프로젝트 | 함수 만들기·고치기, 새 HTTP 함수 공개 호출 설정(`cloudfunctions.functions.setIamPolicy`, firebase-tools `checkIam.js`) |
   | 〃 | Firebase 뷰어 `roles/firebase.viewer` | 프로젝트 | firebase-tools가 먼저 확인하는 `firebase.projects.get`(`requirePermissions.js`) |
   | 〃 | 서비스 사용량 소비자 `roles/serviceusage.serviceUsageConsumer` | 프로젝트 | API 켜짐 확인 |
   | 〃 | 서비스 계정 사용자 `roles/iam.serviceAccountUser` | **실행 계정 하나** | 함수를 실행 계정으로 배포(actAs) |
   | 〃 | 보안 비밀 뷰어 `roles/secretmanager.viewer` | **비밀값 `OPENAI_API_KEY` 하나** | 배포가 실행 계정의 접근 권한이 이미 있는지 확인. 있으면 정책을 고치지 않음(firebase-tools `gcp/secretManager.js` `ensureServiceAgentRole` 확인). 값 읽기 권한 없음 |
   | 〃 | Workload Identity 사용자 `roles/iam.workloadIdentityUser` | 배포 계정, 이 저장소 주체만 | GitHub Actions(main)만 배포 계정이 됨 |
   [확인 필요] 2세대 공개 호출 설정에 Cloud Run 정책 권한이 따로 필요한지, 2세대 빌드 계정(새 프로젝트는 기본 Compute 계정)에 배포 계정의 actAs가 필요한지. 첫 배포가 권한 오류를 내면 오류에 나온 권한 이름을 개발2팀에 알려 주세요(넓은 역할을 미리 주지 않습니다).
7. (선택) 빌드 이미지 정리 정책: 배포 로그에 "cleanup policy" 경고가 나오면 https://console.cloud.google.com/artifacts?project=klant-studio → `gcf-artifacts` 저장소 → **정리 정책** → 1일 지난 이미지 삭제. 배포 계정에 Artifact Registry 관리자를 주지 않기 위해 사람이 한 번 합니다. 경고만이면 두어도 됩니다.

**D. GitHub 연결과 켜기**
8. GitHub 환경: https://github.com/js880621-svg/klant-studio/settings/environments/new → 이름 **`production`** → **Configure environment** → Deployment branches and tags: **Selected branches and tags → Add deployment branch rule → `main`** → 같은 화면 **Environment variables**에 `GCP_WIF_PROVIDER`, `GCP_DEPLOY_SA`(6번 출력값) 추가. (원하면 Required reviewers에 사장님 계정 — 배포마다 승인 버튼)
9. 설정 값(비밀 아님, 같은 `production` 환경 변수): `AI_PROVIDER`=`openai`, `AI_MODEL`, `AI_RATES_USD`(요율표 JSON — 공식 가격표 확인 뒤 개발2팀·AI팀이 값을 드림). 한도는 기본값(월 75·일 30)이면 넣지 않아도 됩니다. **`AI_PROVIDER`를 넣기 전에는 배포돼도 생성 요청이 "점검 중"으로 끝나 비용 0.**
10. 배포·주소: `functions/`를 바꾼 PR이 main에 합쳐질 때 자동 배포됩니다(수동 실행 없음 — 설정을 마치면 개발2팀이 배포용 작은 PR을 올립니다). 끝나면 함수 주소(예상 `https://asia-northeast3-klant-studio.cloudfunctions.net/aiRelay` [확인 필요])를 개발2팀이 저장소 루트 **`ai-config.json`** `{"relay": "<주소>"}` PR로 앱에 넣습니다(`tools/build.js`가 운영 빌드에만 `window.KLANT_AI_RELAY`로 넣음). 사장님은 그 PR을 합치기만 합니다. 이때부터 Render → AI 수정의 실행 버튼이 켜집니다.

**미리보기 분리(AI 켜기 전, 사장 결정)**: 무료 GitHub 조직 만들기 → 그 조직에 `studio-preview-part1` 저장소(Pages 켬) → klant-studio 저장소 변수 **`PREVIEW_REPO`** = `<조직>/studio-preview-part1` → 비밀값 `PREVIEW_TOKEN`을 그 저장소 쓰기 권한 토큰으로 교체(4단계).

**지역:** 기본 `asia-northeast3`(서울). firebase-tools 15.39의 2세대 지역 표(`pricing.js V2_REGION_TO_TIER`, 2등급·최대 CPU 4)와 firebase-functions `SUPPORTED_REGIONS`에 들어 있음을 확인. 공식 문서 원문은 접근 차단으로 미확인. 배포가 지역 오류로 실패하면 저장소 변수 `AI_REGION`=`asia-northeast1`(도쿄).
