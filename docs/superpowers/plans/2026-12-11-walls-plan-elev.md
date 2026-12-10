# 벽체 넣기, 평면·입면 버튼, 입면도 추가 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 도면 칸에 벽체 파일과 `실행`을 넣어 3D Render에 벽체를 세우고, 무대에 평면·입면 전환과 입면도 여러 장을 더한다.

**Architecture:** 벽체는 `src/c_wall.js`(새 파일)가 읽기·검사·좌표 변환·미리보기를 맡고, `c_draw.js`는 탭과 `실행`(공간에 반영하는 유일한 길)을, `b_view.js`는 벽 상자 그리기와 카메라 쪽 벽 숨기기를, `c_ui.js`는 평면 그림을 맡는다. 새 외부 라이브러리는 없다.

**Tech Stack:** 순수 JS(한 개의 IIFE로 묶임), three.js(이미 사용), Playwright 흐름 시험(`/home/claude/klant-harness`).

**Spec:** Claude 문서 "KLANT 홈페이지 설계: 벽체 넣기, 평면·입면 버튼, 입면도 추가" (문서 id `33e8cf0f-7bba-4587-9072-d2286fe9b79f`, 2026-12-11 승인)

## Global Constraints

- 도면이나 벽체를 넣는 것만으로 공간 치수가 바뀌지 않는다. 바뀌는 것은 `실행`뿐이다.
- 허용 범위(`ROOMDIM`): 가로 600~8,000, 깊이 600~6,000, 높이 1,800~3,500. 벗어나면 아무것도 반영하지 않고 이유를 알린다.
- 벽체 파일: `unit`은 `mm`만, 벽 300개 이하, 좌표는 유한한 숫자. 어긋나면 넣지 않고 한 줄로 알린다.
- 입면도는 최대 4장, 정면은 한 장. 열 때 무대는 항상 `입면`.
- 저장 규칙·권한은 바꾸지 않는다. 프로젝트 문서에 배열 안의 배열을 넣지 않는다(Firestore 제한).
- 예전에 저장한 프로젝트(`p.draw.elev` 한 장, `p.walls` 없음)가 그대로 열려야 한다.
- 화면 글자는 한국어, 기존 클래스(`seg sm`, `btn sm`, `chips`, `dimin`, `note`)를 쓴다.

## Review Focus

1. 숫자가 아닌 좌표, 뒤집힌 사각형, 빈 `walls`가 든 벽체 파일 → 거절하고 화면은 그대로다. (Task 2 시험 "잘못된 파일")
2. 아무것도 넣지 않았거나 이미 반영한 상태에서 `실행` → 버튼이 꺼져 있고 눌러도 변화가 없다. (Task 1 시험 "빈 실행")
3. `front`가 `left`/`right`인 벽체 → 가로·깊이가 바뀌어 계산되고 범위 검사도 바뀐 값으로 한다. (Task 2 시험 "정면 벽 바꾸기")
4. 정면 입면도를 뺐을 때 → 정면 밑그림이 사라지고 남은 첫 장이 정면이 된다. (Task 5 시험 "정면 빼기")
5. 벽체가 반영된 프로젝트를 저장하고 다시 열기 → 벽체, 정면 벽, 반영 상태가 그대로다. (Task 3 시험 "저장 뒤 다시 열기")

---

### Task 1: `실행` 버튼 (공간에 반영하는 유일한 길)

**Files:** Modify `src/c_draw.js`, `src/head.html` · Test `klant-harness/flow9.js`(고침), `klant-harness/drawlib.js`(`run` 도우미)

**Interfaces — Produces:**
- `dwgSettle(kind)`: 반영하지 않는다. `D.over`를 계산하고 `DRAW.todo = true`, 화면만 갱신.
- `dwgWant(): {w, d, h, over, any}`: `실행`이 넣을 값. 벽체(Task 2) > 평면도(w, d) > 정면 입면도(h, 평면도 없으면 w도). `over`는 범위를 벗어난 항목 이름 또는 `''`.
- `dwgRun(): boolean`: `over`면 알리고 `false`. 아니면 `setRoom`, 평면·정면 입면 밑그림 자르기(`dwgCrop`), 벽체 켜기, `DRAW.todo = false`, 알림(되돌리기: 치수와 벽체 켜짐 상태).
- `#dwgRun` 버튼(도면 머리줄 오른쪽, 넣은 것이 없으면 `disabled`, `DRAW.todo`면 `class="todo"`).

- [ ] Step 1: `flow9.js`를 고친다 — 첨부 뒤 "공간 그대로(3200 x 2000 x 2400)" 확인, `run()` 뒤 기존 기대값 확인. 새 확인: "빈 실행: 버튼 disabled", "범위 밖: 실행해도 공간·밑그림 그대로(`p.room.plan == null`)".
- [ ] Step 2: 실행해 새 확인이 FAIL인지 본다 (`cd /home/claude/klant-harness && LC_ALL=C.UTF-8 node flow9.js`).
- [ ] Step 3: 구현.
- [ ] Step 4: `sh use-repo.sh` 뒤 flow9 전부 PASS.
- [ ] Step 5: 커밋.

### Task 2: 벽체 탭과 벽체 파일

**Files:** Create `src/c_wall.js` · Modify `src/c_draw.js`(탭 `wall`, 파일 입력 분기), `src/head.html`(탭 버튼, CSS), `src/c_ui.js`(`tidy`), `tools/build.js`, harness `build.sh`·`build-site.js`·`use-repo.sh` · Test `klant-harness/flow10.js`(새 파일), fixture `fix/walls.json`(시험 벽체 22조각·개구부 4곳, room [0,0,3050,1945], front top), `fix/walls-bad*.json`

**Interfaces — Produces (c_wall.js):**
- `wallParse(text): {ok: true, data: W} | {ok: false, why: string}` — `W = {name, h, room: [x0,y0,x1,y1], front, walls: [{g: 0|1, r: [x0,y0,x1,y1]}], opens: [{n, r, sill, head}]}` (g 0 구조벽, 1 경량벽·마감). `room`이 없으면 `[0,0,…]`을 만들 수 없으므로 거절.
- `wallDims(W): {w, d, h}` — `front`가 `left`/`right`면 가로·깊이를 바꾼다.
- `wallBoxes(W): [{g: 0|1|2, x0, x1, z0, z1, y0, y1, far, near, left, right}]` — 방 좌표(mm; x 정면 벽 따라 0..w, z 정면 벽 0에서 앞쪽 d), g 2 = 문 위 벽. 정면 변환: top `x=X-rx0, z=ry1-Y` · bottom `x=rx1-X, z=Y-ry0` · left `x=Y-ry0, z=X-rx0` · right `x=ry1-Y, z=rx1-X`.
- `wallSvg(W): SVGElement` — 위에서 본 그림(정면 벽이 위), 구조벽 `#55585c`, 경량벽 `#b9b4aa`, 개구부 초록 `#2f9e5a`.
- `renderWall(body)`, `wallAttach(file)`, `wallRemove()`; 프로젝트 항목 `p.walls = W + {on: boolean}`.

- [ ] Step 1: `flow10.js` A — 벽체 탭 빈 상태 문구, `walls.json` 넣기 → 요약 "벽 22조각 · 문·통로 4곳 · 공간 3,050 × 1,945 × 3,050", 공간은 그대로, `실행` → `3050 x 1945 x 3050`, 되돌리기 → 원래 값, "잘못된 파일" 3종 거절 문구, "정면 벽 바꾸기"(left → 실행 → `1945 x 3050 x 3050`), `벽체 빼기`.
- [ ] Step 2: FAIL 확인 → Step 3: 구현 → Step 4: PASS → Step 5: 커밋.

### Task 3: 3D Render에 벽체 세우기

**Files:** Modify `src/b_view.js` · Test `flow10.js` B

**Interfaces — Consumes:** `wallBoxes(W)`. **Produces:** `V.wallG`(THREE.Group, 상자마다 `userData.side`), `V.cullWalls()`(매 프레임: 카메라가 방의 앞쪽이면 `near`, 왼쪽 밖이면 `left`, 오른쪽 밖이면 `right`, 뒤쪽이면 `far` 상자를 숨김).

- [ ] Step 1: 시험 — 실행 뒤 3D Render로 가면 `V.wallG.children.length === 25`(벽 22 + 문 위 3), 상자 벽 평면이 없고, `V.setCam('front')` 뒤 `near` 상자가 모두 숨음, "저장 뒤 다시 열기"에서 같은 수.
- [ ] Step 2~5: FAIL 확인, 구현(벽체가 켜지면 뒷벽·옆벽 평면·shell·걸레받이를 만들지 않고 바닥을 벽체 범위로 넓힘), PASS, 커밋.

### Task 4: 평면·입면 버튼

**Files:** Modify `src/head.html`(`#viewSeg`), `src/c_ui.js`(`S.view2`, `renderPlan`, `renderElev` 첫 줄에서 분기, `renderTop`/`renderStage`에서 버튼 상태) · Test `flow10.js` C

**Interfaces — Produces:** `S.view2: 'elev' | 'plan'`(프로젝트를 열 때 `'elev'`), `renderPlan()` — `#elev`에 위에서 본 SVG(정면 벽이 위)와 `marks`(공간 가로 `w`, 깊이 `d`, 칸 폭 `bay<i>`)를 `placeDims`로 놓는다. 벽체가 켜져 있으면 `wallBoxes`를 그리고, 평면 밑그림(`p.room.plan`)을 연하게 깐다.

- [ ] Step 1: 시험 — 버튼 두 개, 기본 `입면`, `평면`을 누르면 `#elev svg[aria-label^="평면"]`, 깊이 입력칸에 2,100 → 공간 깊이 2,100, 칸 폭 입력 반영, `입면`으로 돌아오면 기존 그림, 390px에서도 버튼이 보임.
- [ ] Step 2~5: FAIL 확인, 구현, PASS, 커밋.

### Task 5: 입면도 여러 장

**Files:** Modify `src/c_draw.js`, `src/c_ui.js`(`dwgFaceUrl` 쓰는 곳은 그대로) · Test `flow10.js` D

**Interfaces — Produces:** 자리 이름 `DSLOT = ['elev', 'elev2', 'elev3', 'elev4']`, `dk(key)`(자리 → `DKIND` 항목), `DRAW.es`(보고 있는 입면 자리), `p.draw.front`(정면 자리, 기본 `'elev'`), `eFront(p)`. 밑그림·높이 인식은 정면 자리만.

- [ ] Step 1: 시험 — `입면도 추가`로 2장, 이름표 2개, 둘째를 `정면으로 쓰기` → 실행 → 높이가 둘째 도면 값, "정면 빼기" → 첫 장이 정면·밑그림 없음(`p.room.face == null`), 5번째 추가 불가, 저장 뒤 다시 열기, 예전 프로젝트(`p.draw.elev`만) 열기.
- [ ] Step 2~5: FAIL 확인, 구현, PASS, 커밋.

### Task 6: 문서, 전체 시험, 올리기

- [ ] README·DESIGN에 새 화면을 적는다. 프로젝트 문서(운영 메모)를 고친다.
- [ ] 전체 흐름 시험(flow1~10)과 사이트 빌드 시험(flow6·7·8)을 돌린다. 화면 폭 1440·1100·390을 본다.
- [ ] `git push origin main` 뒤 올라간 `index.html`의 해시가 시험한 파일과 같은지 확인한다.
- [ ] PC의 `klant_walls_data.json`에 `room`, `front`를 넣고 블렌더 결과가 같은지 확인한다.
