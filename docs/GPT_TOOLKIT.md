# KLANT GPT 재사용 도구·개발 안내

기준일: **2026-12-11 (Asia/Seoul)**. 소스 확인 기준: `656bb0d119cc19593da3aa0b8993648ae06fb423`.

이 문서는 홈페이지 작업에 사용한 도구와 코드에 포함된 라이브러리를 다음 GPT/Codex 작업이 다시 확인할 수 있게 정리한 것입니다. 버전과 상태는 기준 시점의 기록입니다. 앞으로 작업할 때는 저장소 최신 코드와 연결된 계정의 권한을 먼저 확인합니다.

- 저장소: https://github.com/js880621-svg/klant-studio
- 홈페이지: https://js880621-svg.github.io/klant-studio/#design/work
- 개발 규칙: [AGENTS.md](../AGENTS.md)
- 화면 기준: [DESIGN.md](../DESIGN.md)
- 기능·배포·미검증 범위: [2026-12-11 변경 기록](RELEASE-2026-12-11.md)
- 기계 판독용 목록: [toolkit-manifest.json](toolkit-manifest.json)

## 실제 작업에 사용한 도구

| 구분 | 도구·프로그램 | 사용 범위와 보관 방식 |
| --- | --- | --- |
| 개발 | GPT/Codex, 셸·파일 편집 도구 | 소스 분석·수정·검증. 재사용 절차와 소스 지도를 이 저장소에 보관합니다. GPT 모델·도구 제공 상태는 사용 환경마다 다시 확인합니다. |
| 원격 소스 | GitHub 연결 도구 | 소스 조회, 커밋·브랜치·PR·병합, Actions·게시 상태 확인에 사용했습니다. 앞으로도 해당 계정의 저장소 접근 권한이 필요합니다. |
| 로컬 도구 | Node.js 24.22.3, Git 2.56.1, Python 3.12.16 | 기준 실행 환경에서 확인한 버전입니다. 프로젝트 자체 요구는 Node.js 20 이상이며 Git·Python 버전이 앱 런타임 요구는 아닙니다. |
| 화면 검토 | Cloud Chrome/CUA, `sites-preview` | 브라우저 조작과 로컬 미리보기에 사용했습니다. 환경 제공 도구이며 사용자 컴퓨터에 설치한 프로그램이라는 뜻은 아닙니다. |
| 자동 검증 | GitHub Actions | `actions/checkout@v4`, `actions/setup-node@v4`, Node 20, `ubuntu-latest`. 패치 버전은 워크플로에 고정하지 않았습니다. |
| 공개 게시 | GitHub Pages | 이 저장소 홈페이지의 실제 호스팅입니다. 로컬 미리보기와 구분합니다. |

## 홈페이지 코드에 포함된 라이브러리

| 라이브러리·버전 | 역할 | 소스 위치·불러오는 방법 |
| --- | --- | --- |
| Three.js **0.147.0 / r147** | 실시간 WebGL 3D | `src/head.html`, jsDelivr CDN. |
| OrbitControls·RoomEnvironment·RectAreaLightUniformsLib **r147** | 카메라 조작·환경 반사·선반 면광원 | `src/head.html`, Three.js와 같은 버전의 CDN. |
| GLTFLoader **r147** | GLB 모델 읽기 | `vendor/GLTFLoader.r147.js`, `src/b_view.js`에서 필요할 때 로딩. `vendor/LICENSE.three.txt`의 MIT 고지를 유지합니다. |
| Firebase Web SDK **13.5.0** | Firebase App 연결 | `vendor/firebase-app-compat.js`의 SDK 등록값 기준. `tools/build.js`가 SDK 태그와 공개 브라우저 설정을 주입합니다. |
| Firebase Auth compat **0.6.17** | 로그인·계정 | `vendor/firebase-auth-compat.js`. 이 값은 개별 구성 요소 버전이며 전체 Firebase SDK 버전과 다릅니다. |
| Firebase Firestore compat **0.4.19** | 프로젝트·품목·자료 저장 | `vendor/firebase-firestore-compat.js`. 개별 구성 요소 버전입니다. |
| Tesseract.js **7.0.0** | 이미지 도면 숫자 OCR | `src/c_draw.js`, 필요할 때 CDN에서 로딩. 이번 화면 검토에서 OCR 실행을 전수 검증한 것은 아닙니다. |
| pdfjs-dist **4.10.38** | PDF 읽기·미리보기 | `src/c_ui.js`의 PDFJS 설정, 필요할 때 CDN에서 로딩. PDF 업로드 전수 검증 완료라는 뜻은 아닙니다. |
| 맑은 고딕 우선 CSS | 글자 표시 | `src/head.html`의 `--font`. 기기 글꼴을 사용하며 글꼴 파일을 복제·배포하거나 사용자 PC에 설치한 것은 아닙니다. |

주요 CDN 주소:

- `https://cdn.jsdelivr.net/npm/three@0.147.0/`
- `https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js`
- `https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/`

코드와 로컬 `vendor/` 파일은 저장소에 보관됩니다. CDN 의존 파일 전체를 오프라인 보관한 상태는 아니므로 네트워크 없는 실행 패키지로 해석하지 않습니다. Firebase vendor의 라이선스 전문을 새로 수집·감사한 작업도 아닙니다.

## 프로그램 구조와 실행

`package.json`은 `klant-studio` 0.1.0, CommonJS, Node.js `>=20`을 지정합니다. npm dependencies 목록은 없습니다. 정상 빌드에는 `firebase-config.json`과 기존 `vendor/`가 필요합니다.

```bash
npm test
npm run build
```

첫 명령은 `node --test tests/*.test.js`, 두 번째는 `node tools/build.js`입니다. `npm install`을 필수 준비 단계로 추가할 필요는 없습니다. 단, `tools/build.js`는 로컬 `node_modules/firebase`가 있으면 그 SDK를 `vendor/`에 복사하므로 의도하지 않은 Firebase 업그레이드를 피하고 변경 파일을 확인합니다.

| 원본 | 역할 |
| --- | --- |
| `src/head.html` | 화면 구조·스타일·정적 DOM·외부 3D 라이브러리 |
| `src/a_core.js` | 품목 ID·코드, 치수·제작 조건, 포스트 연결, 견적, 저장 |
| `src/b_view.js` | Three.js, GLB, 재질·빛·카메라, 이동 후보·캡처 |
| `src/c_site.js` | Firebase 로그인·계정·역할 |
| `src/c_wall.js` | 벽체 JSON 읽기와 형상 |
| `src/c_draw.js` | 도면·OCR·축척·벽·입면 4장·정면 선택 |
| `src/c_workflow.js` | 실행 취소·속성·이력·고객 제안·휴지통 |
| `src/c_ui.js` | 이벤트 연결·화면 갱신·PDF 미리보기 |
| `firestore.rules` | 서버 읽기·쓰기 권한 원본. 운영 서버에는 별도 적용 |
| `tools/build.js` | 위 소스를 정해진 순서로 묶어 `index.html` 생성 |
| `tests/` | 계산·도면·저장·뷰어·작업 흐름 자동 검증 |
| `.github/workflows/build.yml` | PR 검증, main 검증·빌드·Pages 게시 요청 |

`index.html`은 생성물이므로 직접 편집하지 않습니다. 정적 파일을 HTTP 미리보기로 열어 확인하며, 새 미리보기 환경에서는 기존 도구의 사용법과 접속 주소를 다시 확인합니다. `file://`만으로 인증·모듈 로딩까지 정상이라고 판단하지 않습니다.

## 다음 GPT 작업 방법

다음과 같이 요청할 수 있습니다.

> KLANT 작업을 이어가줘. 저장소의 AGENTS.md와 docs/GPT_TOOLKIT.md를 읽고 최신 코드를 확인한 뒤, [수정할 화면과 원하는 동작]을 반영해줘. 실제 검증 결과와 게시 상태를 구분해서 알려줘.

1. 지정 저장소 최신 head와 작업 중 변경, 개발 안내를 읽습니다.
2. 이번 요청에 필요한 소스를 분석하고 수정합니다. 제조사 규격과 단가를 추정하지 않습니다.
3. 동작 변경은 관련 테스트와 빌드를 실행하고 브라우저에서 확인합니다. GPU 사용이 불가능하면 그 한계를 기록합니다.
4. 최신 원격을 다시 확인해 동시 변경을 보존하고 저장합니다. 승인된 게시 범위 안에서 Actions와 Pages의 해당 커밋 완료를 확인합니다.
5. 서버 규칙이나 유료 외부 렌더 서비스는 별도 연결·배포·검증 상태를 확인합니다.

GPT에 연결된 GitHub 도구는 다음 작업 환경에서 다시 사용할 수 있는지 확인해야 합니다. 계정 인증·유료 이용권·API 권한·프로그램 실행 파일을 이 문서로 복제하거나 보존하지 않습니다. 개인 작업 절차가 별도로 등록되어 있어도 저장소 최신본을 먼저 읽습니다.

## 사용 완료로 기록하지 않는 항목

| 항목 | 현재 사실과 필요한 후속 작업 |
| --- | --- |
| Blender·3ds Max | 이번 코드 작업에서 실행·설치하지 않았습니다. 3DS는 직접 읽지 않으며 변환 프로그램에서 단위·축·재질을 확인해 GLB로 변환하는 경로입니다. |
| Figma·React·Vite·VS Code | 이 정적 앱의 이번 작업 도구·의존성으로 확인되지 않았습니다. 도구 목록을 저장했다는 이유로 추가 설치된 것으로 표시하지 않습니다. |
| OpenAI 유료 이미지 API·3DStudio AI Render | 이번 홈페이지 수정에서 호출하거나 통합하지 않았습니다. 최종 GI·패스 트레이싱·CG 노이즈 제거 엔진도 구현 완료로 기록하지 않습니다. |
| 실제 GPU·제조사 GLB | 검토 브라우저에서 WebGL이 비활성화되어 실제 재질·그림자·조작 시각 확인이 남아 있습니다. |
| Firebase 규칙·Emulator | 규칙 원본을 준비했으며 운영 배포·Emulator 검증은 완료하지 않았습니다. 웹 배포와 별개입니다. |
| Cloud Storage 이전 | 기존 Firestore 조각 저장을 유지했습니다. 파일 저장소 마이그레이션을 수행하지 않았습니다. |
| 범용 CAD·주방 전용 설계 | 정면 설치 벽 중심의 부품 조합입니다. 개별 회전·전 벽 자동 장착·DWG/DXF 자동 해석은 구현 완료가 아닙니다. Kitchen은 정보 저장 범위입니다. |

기준 배포의 자동 테스트 **89개와 빌드 통과**는 [변경 기록](RELEASE-2026-12-11.md)에 기록되어 있습니다. 이 문서 저장을 새 전체 테스트·운영 보안 검증·GPU 렌더 품질 검증으로 대신하지 않습니다. 선반 조명은 발광 표시와 별개로 공간 조도 계산이 처음 8개에 제한되며 12V, 1m당 10W 합산을 사용합니다.

## 설계 화면에서 견적 확인 및 인쇄

Patchwall 공개 구성기의 사용 흐름을 참고해 KLANT 작업면 상단에 확정 단가 소계, 샘플 여부와 미확정 건수를 표시하고 상세 견적을 열 수 있게 했습니다. `src/c_ui.js`의 기존 견적 결과를 사용합니다. `견적 인쇄 · PDF 저장`은 브라우저 인쇄 창에서 PDF를 선택하는 방식입니다. 인쇄에는 프로젝트명, 공간 치수, 품목·수량·금액과 미확정 사유가 들어갑니다. 외부 PDF 라이브러리나 상담·분석 스크립트는 추가하지 않았습니다.

참고 사이트의 공개 번들 `/assets/index-BGMBfQnk.js`에서 Three.js r170, OrbitControls, GLTFLoader와 ChannelIO 호출을 확인했습니다. 공개 페이지에서 Google 태그와 Meta Pixel 로딩을 확인했습니다. 제작 과정의 AI·GPT 스킬이나 비공개 서버 구현은 공개 페이지에서 확인할 수 없습니다.

## 공유 대화의 코드 배치 흐름 보완

[공유 대화 반영 기록](CLAUDE-INTEGRATION-2026-12-11.md)에 이번 변경 범위를 기록했습니다. 기존 Three.js·Firebase 구조를 유지하고 의존 라이브러리는 추가하지 않았습니다. 코드 입력은 카탈로그 고정 영역으로 이동했으며, 정확한 등록 코드와 명시한 수량·칸 번호를 검사합니다. `proposeCatalogPlacement`는 복제한 후보를 검증하고, 화면은 전체 일괄 입력이 성공했을 때만 반영합니다. `swapPart`도 위치·ID·연결을 유지하는 교체 후보를 검증합니다. 카탈로그 갱신 때 견적과 제작 조건 표시를 함께 갱신합니다. 설치되지 않은 외부 플러그인이나 운영 계정 권한을 새로 연결한 작업은 아닙니다.
