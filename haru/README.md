# Haru

Haru is WinBar's day planner: a web app built around a 24-hour dial, opened from the emblem next to the flame in the menu bar. Drag the ring to plan, check tasks off, and watch the dot emblem in the centre fill as the day gets done.

**Live:** https://ilfpns.github.io/WinBar/

- **Today** — drag on the ring to add a block; drag across tasks to select several and edit them together. Done tasks are filled and carry a check; a task can hold a note (a dot by its name). A new day starts at a time you set (drag the ↺ mark on the ring, or Settings → Today); the day that ended stays in the calendar.
- **School timetable** — Settings → Today: find a school, pick a class, Apply puts today's lessons on Today. 대덕소프트웨어마이스터고 comes from 컴시간알리미 (with its bell times); other schools from NEIS.
- **Calendar** — Korean holidays & observances, the school's academic calendar, day memos (with images) and statistics. **Week** shows seven days as small dials; days ahead can be planned with a template (one day, or the week's weekdays at once), and a plan becomes Today when its day begins.
- **News** — headlines on the globe, and attendance: check in daily; the days you checked in fill the grass.
- **Chat** (one room for everyone invited), **Words**, **Journal** (pages in folders, photos inline in the text, pinning, share to **Archive**), and **Your days** — Today's history as statistics at the top of Journal.
- **Accounts** — invite-only Google sign-in; everyone's planner is their own and syncs across devices (Firestore). Today of another member can be looked at, read only.
- Progress is measured against the whole day: finishing every block of a fully planned 24h is 100%.
- Opened from WinBar (`?winbar=1`), finishing tasks updates the WinBar menu-bar emblem via `winbar://`.

## Develop

```sh
cd haru
npm install
npm run dev      # http://localhost:5173
npm run build    # type-check + production build into dist/
npm run calendar # refresh holidays + school calendar (public/data/calendar.json)
npm run school   # refresh the school timetable from 컴시간알리미 (public/data/school-timetable.json)
npm run deploy   # publish to https://ilfpns.github.io/WinBar/
```

`npm run deploy` builds for GitHub Pages and publishes `dist/` to the `gh-pages` branch.

### Cloud & data

- `firestore.rules` — paste into Firebase console → Firestore → Rules after it changes (owners, invites, profiles, Archive, `config`).
- GitHub Actions: `haru-news.yml` (headlines + school timetable) publishes into `gh-pages`. GitHub runs scheduled jobs late, sometimes by hours.
- An NEIS API key, if any, goes in Firestore `config/neis` (`{ key }`), never in the site.

### Claude (MCP)

`mcp/haru-mcp.mjs` is an MCP server that lets Claude (Claude Code, Claude Desktop) read and arrange your Haru: Today's tasks (add, change, check off, remove), days planned ahead, the calendar (holidays, school calendar, memos), past days, Journal pages, and the others' Today (read only). It signs in as your own invited account, so `firestore.rules` apply as in the app; what it writes shows up in every open Haru through the sync. Node 18+, no dependencies; needs `haru/.env.local` (the same `VITE_FIREBASE_*` the build reads).

```sh
node mcp/haru-mcp.mjs login    # once: sign in with Google in the browser (token kept in ~/.config/haru-mcp, mode 600)
claude mcp add haru -s user -- node "$(pwd)/mcp/haru-mcp.mjs"    # Claude Code
```

Change log: every change to your data — in any browser or by Claude — is appended to `logs/{uid}/entries` (Firestore; append-only, the app never shows it) with what it was before and after, including what another device's copy replaced. Ask Claude for it with the `haru_log` tool to see what happened or get something back.

Claude Desktop: Settings → Developer → Edit Config, add `"haru": { "command": "node", "args": ["/absolute/path/to/haru/mcp/haru-mcp.mjs"] }` under `mcpServers`. `node mcp/haru-mcp.mjs whoami` / `logout` show or forget the account.

## Changes

앱 안에서는 설정 → What's new에서 같은 패치노트를 본다 (`src/ui/changelog.ts`).

- **v2.51** (2026-12-08) — Terminal: `--gray-btn-hover` 회색으로, `.btn-accent`·`.btn-solid`·`.lib-add`는 어두운 바탕 + 초록 테두리·글자, 레일 빛 끄기, 달력 오늘·고른 칸과 설정 현재 페이지의 초록 채움·발광 제거
- **v2.50** (2026-12-08) — Terminal에서 쉬는 상태의 `.orb-core`(accent 채움)를 어두운 원 + 초록 테두리·글자로
- **v2.49** (2026-12-08) — Dot board 전용 규칙(`.bd-*`, `.board-body`)을 `31-board-page.css`로 떼어 `board.ts`에서 불러옴 (시작 CSS 252 → 248KB)
- **v2.48** (2026-12-08) — 코드·HTML 어디에서도 쓰지 않는 클래스 22개의 CSS 규칙 정리(`j-tab-*`, `j-row*`, `j-folder-bar`, `att-sw`, `toast-stack` 등)
- **v2.47** (2026-12-07) — `sw.js`: 페이지는 저장본 먼저·뒤에서 갱신(배포는 새 워커 + 새 버전 카드), 에셋은 이 빌드 캐시에서만 찾기. `vite.config.ts`: main.ts에서 정적 import로 닿는 모듈을 `startup` 한 조각으로(요청 73 → 49)
- **v2.46** (2026-12-07) — `.empty-sweep`·`.empty-dot` 4→2회, `rail-breathe` 3→2회 (켠 직후 15초 CPU 약 1.0% → 0.8%)
- **v2.45** (2026-12-07) — `orb.ts` 숨쉬기 감쇠를 실제 프레임 간격으로(64ms 상한 때문에 2배 느렸음)·`BREATH_GONE` 0.02, Geist 글꼴을 `wght@400..700` 한 범위로(파일 한 번, 진짜 굵기), 쓰지 않는 채팅 CSS 제거, Terminal `.btn-solid` 초록·점선 포커스 제거
- **v2.44** (2026-12-07) — 패치 노트를 `ui/changelog-notes.ts`로, 투어 글을 `ui/tour-steps.ts`로 떼어 필요할 때만 받음(시작 시 `VERSION`만, 빌드가 두 버전 일치를 검사), Terminal의 `.card-title`·`.palette-group` 대괄호와 `.set-title`·`.cal-title h1`의 `#`, 안쪽 점선 포커스, `pwa.ts`의 등록 없음 처리
- **v2.43** (2026-12-07) — `.sum-review`, `.ed-close`의 오른쪽 음수 여백 제거(스크롤 상자에 잘림)
- **v2.42** (2026-12-07) — Terminal의 직각 처리(`border-radius: 0` 목록, `--radius-*: 0`) 제거: 모양은 기본값, CLI 느낌은 글꼴·프롬프트·초록으로만
- **v2.41** (2026-12-07) — Terminal을 다크로(라이트 토큰 상속 제거, Geist Mono), 설정 `.set-seg` 줄바꿈, 출석 달 이름 끝 정렬, 제목 줄 `--tb-bg: var(--bg)`, Terminal 패널의 backdrop-filter 유지(빼면 다이얼 애니메이션이 전체를 다시 그림)
- **v2.40** (2026-12-07) — Terminal 테마(`tokens.css`의 `[data-theme="terminal"]`, `41-terminal.css`): 라이트 토큰을 이어받은 흰 바탕, JetBrains Mono, `--signal` 초록 하이라이트, `./` 목록·`#` 제목·`$` 인사말과 깜빡이는 커서
- **v2.39** (2026-12-04) — Moss 테마(`tokens.css`의 `[data-theme="moss"]`, `40-moss.css`): 별 타일 두 겹(`--stars`, `--noise`)과 산호·보라 성운 빛, Geist Mono, 왼쪽 목록의 눈금과 가장자리 점(`.nav-knob`, `drawers.ts`의 `aim`)
- **v2.38** (2026-12-02) — 할 일이 옆 할 일로 들어가면 옆 할 일이 줄어듦(`makeRoom`, 저장·다이얼 미리보기 둘 다; 통째로 덮기·가르기는 거절), 크기 조절 뒤 패널 내용 재등장 애니메이션 제거, 왼쪽 패널 크기 손잡이를 잘리는 영역 밖에서 안으로, `lostpointercapture`로 resizing 해제
- **v2.37** (2026-12-02) — 시간 휠이 도는 동안 가운데 칸이 바뀔 때마다 바로 반영(`follow`), 손으로 돌리는 중엔 같은 칸이면 `sync`가 휠을 당기지 않음
- **v2.36** (2026-12-02) — 시간 휠의 분을 1분 단위로(`STEP = 1`, 60칸), 입력칸 ↑ ↓는 `NUDGE = 5` 그대로
- **v2.35** (2026-12-01) — Shift+Enter(줄 끝 공백 두 칸) 줄을 한 줄로: 블록 색·바꾸기가 나뉜 줄 전부에(`ownEnd`), 색 표시는 공백 두 칸 안쪽에, 커서가 공백 두 칸 뒤에 서지 않게(`breakAt`), 중간 Shift+Enter는 앞뒤 연결 유지(빈 줄은 공백만 있는 줄), Enter는 커서 자리에서 깔끔히 둘로, Delete·→·Backspace가 줄바꿈 단위로 동작
- **v2.34** (2026-12-01) — 일기 블록 선택(⋮⋮ 클릭·Shift 범위·⌘ 토글, `.md-picked`)과 선택 키(Delete·⌘C/X/D·↑↓·Shift+↑↓·⌘⇧↑↓·Enter·Esc), 블록 우클릭 메뉴(위/아래 추가·복제·복사·이동·바꾸기·색·삭제, 하위 메뉴), 여러 블록 한 번에 지우기·복제(한 번에 되돌리기), 편집기를 잠깐 벗어났다 같은 줄로 돌아오면 손잡이가 사라지던 문제
- **v2.33** (2026-12-01) — 시간 휠 드래그 부드럽게: 가운데 강조를 `--near`(가운데와의 거리)로 연속 변화(color-mix·scale, transition 제거), 놓을 때 브라우저 smooth 대신 손 속도(최근 100ms)를 이어받는 ease-out 글라이드(rAF), 글라이드 중 다시 잡기
- **v2.32** (2026-12-01) — 시간 휠 마우스 드래그(끄는 동안 스냅 끔, 튕기면 관성, 움직이기 시작해야 포인터 캡처라 행 클릭 유지), 열린 동안 휠·터치를 캡처 단계에서 막아 배경 스크롤·페이지 넘김 차단
- **v2.31** (2026-11-30) — 4개 테마 × 2개 폭 × 창·팝업 17종 자동 점검(네모 틀·글자 대비): Liquid `.btn-sm`이 `.btn-accent`의 배경만 덮던 것(`:not(.btn-accent)`), 통계 제목 한 줄, Light 설정 계정 줄 대비
- **v2.30** (2026-11-30) — Liquid의 `dialog` 유리 규칙을 `dialog:not(.modal)`과 `.modal .modal-card`로 나눔(작은 대화상자의 투명한 바깥 틀에 네모 배경·테두리가 칠해지던 것)
- **v2.29** (2026-11-30) — 검색 창이 열린 동안 wheel·touch를 캡처 단계에서 막음(열린 동안만 리스너, 목록 안은 스크롤 허용), `dialog[open]`이 있으면 페이지 넘김 안 함
- **v2.28** (2026-11-30) — 시작 시 Today 깜빡임 제거(index.html의 `pre-gate`와 연결 화면 대역, account가 이어받음, 그동안 나머지 준비는 바로 시작), 설정 선택 버튼 잘림(행 줄바꿈, 카드 420px 이하에서 균등 분할), 지연 로딩한 07-news.css가 휴대폰 규칙을 덮어쓰던 순서 문제(News 크기 규칙을 01-base로)
- **v2.27** (2026-11-30) — 한국어 사전 분리(`i18n-ko.ts`, 한국어일 때만 import, 그동안 `html.ko-wait`로 가림), today-modes·flow·brief·review 지연 import. 첫 화면 JS 205→169kB
- **v2.26** (2026-11-30) — 조각 보기의 분 단위 갱신은 한 프레임만(`redraw`), 0.7초 60fps 깨우기 없음
- **v2.25** (2026-11-30) — 검색 창을 requestIdleCallback으로 미리 만듦(실제 Chrome 첫 열기 43ms)
- **v2.24** (2026-11-30) — 휴대폰 조건(Pixel 7, CPU 6배·4G) 측정 반영: 한 번도 안 본 페이지는 `content-visibility: hidden`(`.seen`), drawers의 innerWidth·getComputedStyle 강제 레이아웃 제거(미디어 쿼리·ResizeObserver), 터치 탭에서 호버 생략, 시작 단계 더 잘게
- **v2.23** (2026-11-30) — 다이얼 위에 멈춘 커서가 점 무늬를 60fps로 계속 돌리던 것 수정(실제 Chrome 측정에서 발견), 서비스 워커가 페이지를 HTTP 캐시(GitHub Pages max-age 600) 대신 `no-cache`로 받음
- **v2.22** (2026-11-30) — 실제 로그인 상태(사용자 Chrome) 측정 반영: 검색 창을 popover로 재사용(모달의 문서 전체 inert 재계산 제거), Archive 목록·본문은 처음 볼 때(구독·알림은 그대로), 점 숨쉬기 8fps·10초 뒤 정지
- **v2.21** (2026-11-30) — 시작 JS 497→205kB(Journal·Calendar·설정·검색·계정·투어 등 지연 import, 동기화·백업은 `journal-store`만), 첫 화면 뒤 준비를 작은 작업으로 나눔, 시작 중 강제 레이아웃 제거(orb 색·크기, drawers, today-views, splitter는 보이는 페이지만), Firebase 로그인 저장을 localStorage 우선(IndexedDB 0.8초 폴링 제거, 기존 로그인 자동 이전)
- **v2.20** (2026-11-30) — 성능: 유휴 CPU 1.67→0.09%(점 무늬 12fps·20초 뒤 정지, 같은 값이면 안 깨움, 무한 애니메이션 제한), Today 외 초기화는 첫 화면 뒤(`requestIdleCallback`), News·Words·Library·Dot board 지연 로딩(JS·CSS 분리), 변경 기록은 열 때 생성, 편집기는 바뀐 구간만 다시 그림 + 줄 그리기 캐시
- **v2.19** (2026-11-30) — 노션 입력 문법(`[]`·`>`·`"` + 스페이스 → 할 일·토글·인용, `~취소~`·`_기울임_`·`__굵게__`), / 메뉴 Text와 노션 이름, 돌아보기 카테고리 숫자 열 정렬(subgrid)
- **v2.18** (2026-11-30) — ⌘K 전체 검색(`palette.ts`), 하루 돌아보기(리뷰 Day 범위·아침 자동), 토글 블록(`▸`/`▾`), 서식 유지 붙여넣기(`md-paste.ts`), 빈 화면 안내(다이얼·목록·Journal), Journal 투어가 입력을 가로채지 않게, 설정 창 반응형·아이콘 버튼 정렬, 목록 등장 애니메이션, 안 쓰는 `page-drag.ts` 삭제
- **v2.17** (2026-11-29) — Shift+Enter로 이어진 줄(일반 글·목록 항목)을 첫 줄과 한 블록으로(`blockStart`·`blockRange`): 끌기·이동·복제·삭제, 손잡이·강조도 문단 단위, 놓을 자리는 블록 사이만
- **v2.16** (2026-11-29) — 블록 끌기 표시선이 남던 버그(창 전체에서 끝 처리), 밖에서 놓으면 취소, Shift+Enter 줄 간격 촘촘히(일반 글은 Markdown 줄바꿈: 끝 공백 두 칸), 읽기 화면도 Enter 줄은 조금 띄움
- **v2.15** (2026-11-29) — Shift+Enter가 목록·할 일·번호 항목 안 줄바꿈(들여쓴 이어지는 줄, `contLine`), 이어진 줄에서 Enter는 다음 항목·Backspace는 합치기, 읽기 화면도 같은 항목
- **v2.14** (2026-11-29) — 글머리 점 높이를 글자 가운데로(표시 글자 크기가 0이라 middle이 기준선에 붙던 문제)
- **v2.13** (2026-11-29) — 마크다운 편집기 블록화(+/⋮⋮ 손잡이, 끌어 옮기기, 바꾸기·색·복제·삭제 메뉴), 열(`::: col` … `:::`), 서식 막대(굵게·기울임·취소선·코드·`==형광펜==`·`{red}글자색{/}`·링크), Notion 단축키, 콜아웃 6종 추가
- **v2.12** (2026-11-28) — Liquid 색을 연하고 어둡게(채도 낮춤)
- **v2.11** (2026-11-28) — 처음 열었을 때 로고를 누르면 News로 가던 버그(닫힌 All 메뉴가 보이지 않게 로고 위에 남아 클릭을 가로챔) 수정, Liquid를 무채색(검정 → 투명 유리)으로
- **v2.10** (2026-11-28) — Liquid 테마(애플 리퀴드 글래스풍: 색 배경 + 블러·채도 유리, 알약 버튼, 시스템 색, SF 글꼴; `38-liquid.css`), 설정 선택 버튼 줄바꿈 막음
- **v2.09** (2026-11-28) — Neon 테마(`data-theme="neon"`, 토큰은 `tokens.css`, 빛은 `37-neon.css`), 로고 메뉴 전환은 마지막 어두운 테마로
- **v2.08** (2026-11-28) — 카테고리 7개 추가(project·reading·hobby·social·rest·commute·chores, 색·아이콘·`!` 키워드·MCP), 오버뷰는 오늘 쓴 카테고리만, 모르는 카테고리는 Other로 보존(`knownCat`)
- **v2.07** (2026-11-28) — 절전: 쓰지 않으면 검은 화면(시계·지금 할 일)으로 바뀌고 애니메이션·다이얼 점·지구본 정지, 아무 입력에 복귀, 설정에서 끔·2·5·15분
- **v2.06** (2026-11-28) — 시간 입력을 타이핑 + 시·분 휠로 통일(편집기·계획·템플릿·새 하루), Tomorrow 날짜 입력, Tasks 진행 요약·지금 카드·빈 시간 줄, 편집기를 누른 자리에서 열기
- **v2.05** (2026-11-28) — 오버뷰에도 All 버튼(같은 메뉴), 오버뷰를 열면 레일의 All 메뉴가 닫힘, 오버뷰의 페이지 끌기 없앰
- **v2.04** (2026-11-28) — 왼쪽 탭은 Today·Journal·Calendar만, 나머지는 All 버튼(호버) 메뉴로, 구분선 없앰·탭 세 개만 넘기기, News·Words·Dot board·Library 기본 꺼짐, Brief 칩 없앰
- **v2.03** (2026-11-17) — 같은 시간 할 일 중복: 수업·급식·계획을 기기마다 같은 id(`autoId`)·`auto` 표시로 채우고, 합친 뒤 겹침 정리(`settleOverlaps`: 같은 할 일 하나만, 손대지 않은 자동 할 일은 비킴), MCP도 `auto` 유지
- **v2.02** (2026-11-17) — Flow 연결선: 거꾸로 가는 줄에서 연결점 자리 바꿈(선이 양쪽으로 나가 보이던 문제), 카드 폭을 선 배치와 맞춤(232px), 1열이면 연결점 숨김
- **v2.01** (2026-11-17) — Mac·Windows 동기화: 기기 시계가 달라도 체크·수정·삭제가 되돌아가지 않게(항목 시각을 늘 이전 시각보다 뒤로), 템플릿·계획·저널·메모·MCP도 같이
- **v2.00** (2026-11-06) — 학교 시간표: 컴시간알리미 자료가 없는 주에는 NEIS에서 오늘 수업을 가져옴(학교 종 시간 유지)
- **v1.99** (2026-11-04) — 페이지 끝에서 한 번 멈추고 넘어가기(휠·트랙패드·터치), 넘김 기준 40→60px, Flow 새 할 일 카드 UI(Add 버튼)
- **v1.98** (2026-11-04) — 전체 QA, Dot board 다른 멤버 오늘 집계 수정
- **v1.97** (2026-11-03) — Firebase 보강: 유휴 정리를 서버 데이터로만, 동기화 감시 자동 재연결·오류 표시 유지·데이터 검사·1MB 제한, 저장소 막힌 브라우저 대응, 응원 규칙 강화(규칙 다시 게시 필요)
- **v1.96** (2026-11-03) — 아침 브리핑(오늘 링·어제·못 끝낸 일 가져오기·응원·연속 기록), 응원하기 하트(`cheers` 모음, Firestore 규칙 다시 게시 필요)
- **v1.95** (2026-11-02) — 사용 안내 빈 공간 제거, 페이지 안내 단계 세분화와 "해 보기" 줄, 전체 기능 QA
- **v1.94** (2026-11-02) — 로그인 예외 처리 보강: 멈춘 연결 화면 15초 뒤 안내, 실패 이유 표시, 앱 안 브라우저 안내, 업데이트 후 로그인 모듈 못 불러오면 새로고침 안내, 계정 전환 실패 다시 시도
- **v1.93** (2026-11-02) — 로그아웃 후 다시 로그인할 때 초대 계정이 막히던 문제(서버에 다시 묻기·다시 시도 버튼·오래된 기록으로 제거 안 함)
- **v1.92** (2026-11-02) — Library 카드 크기 맞춤·호 끝 정렬·가운데 카드 채움·Git 버튼·로딩 중 크기 조절 바 숨김
- **v1.91** (2026-11-02) — Library Git(Add·Commit·Push), Notion 가져오기 개선(컬럼·토글·표·하위 목록·페이지 순서), 토큰 암호화 저장
- **v1.90** (2026-11-02) — Library 호 위 점이 빠르게 넘겨도 호를 따라 움직임
- **v1.89** (2026-11-02) — Library 쓰기 연동(Notion 블록 단위 저장·페이지·그림, 보관함·GitHub 삭제·그림), Journal 전체로 보기, Esc로 닫기
- **v1.88** (2026-11-02) — 페이지별 첫 안내(Archive → 사용 안내에서 다시 보기), Library 메모(GitHub 자동 커밋)·토큰 만료 안내·처음 화면·카드 애니메이션·크기 조절, Notion 부모 찾기 수정
- **v1.87** (2026-11-02) — 내부 정리: CSS 부분별 분리, Today 보조 화면 폴더, STRUCTURE.md
- **v1.86** (2026-11-02) — Library(Obsidian·GitHub·Notion 노트를 카드로, GitHub 자동 커밋), Today Flow 보기(태스크 다이어그램, 그 안에서 추가), Glass 투명도 설정
- **v1.85** (2026-11-02) — 지난 날 기록은 최근 바뀐 날만 읽기
- **v1.84** (2026-11-02) — 새 날 시작에 걸친 태스크도 지나면 색 표시
- **v1.83** (2026-11-02) — 멤버 Today 보기는 그 사람의 오늘 시간표만
- **v1.82** (2026-10-31) — Review Week·Month·All time, Journal 기록 카드 정리
- **v1.81** (2026-10-31) — Dot board에서 다른 멤버 보드 보기
- **v1.80** (2026-10-29) — 다이얼에서 내일·N일 뒤 계획을 드래그로 작성
- **v1.79** (2026-10-29) — Together(WITH 초대) 기능 삭제
- **v1.78** (2026-10-29) — Today에서 내일·N일 뒤 계획 작성(Tomorrow 칩)
- **v1.77** (2026-10-28) — 인사말 아래 칩을 Today 연속 기록 하나로
- **v1.76** (2026-10-28) — 같은 순간의 두 변경 중 뒤의 것이 동기화되지 않던 문제 (실서버 두 기기 검사에서 발견)
- **v1.75** (2026-10-28) — Today도 할 일별 합치기 / 출석 달력 월 이름 폭
- **v1.74** (2026-10-28) — 전체 QA: 기기 간 항목별 합치기(삭제 기록), Together 수락 재시도, 낮은 창 막대 겹침, 모드 재그리기 절약
- **v1.73** (2026-10-28) — 주간 리뷰 카드 / 카테고리 연속 기록 / Together(멤버와 같이 할 일, 수락하면 내 Today·계획에)
- **v1.72** (2026-10-28) — Dot board 페이지: 카테고리 9개가 하루마다 한 칸씩 자라는 육각형 판, 시간만큼 진하게
- **v1.71** (2026-10-28) — Today 모드 3개(Next 3 hours · This week · Dots): 끌어서 옮기기, 못 끝낸 일 넘기기, Start/Done, 5분 전 알림, 반응형
- **v1.70** (2026-10-28) — 새 하루 시작 시각 동기화 / Plan에서 할 일 고치기·추가 / 템플릿 메모 / 저널 폴더 Claude에게 숨기기 / 세부 일정 접힘 다시 재기 / 새 버전 안내 카드
- **v1.69** (2026-10-27) — 변경 기록(로그): 모든 변경을 전·후 내용과 함께 남김, Claude 연동 haru_log로만 읽음
- **v1.68** (2026-10-27) — 다른 기기 Today·지난 날 기록이 덮어써지던 문제 수정, Import가 지난 날 기록도 클라우드에 복구
- **v1.67** (2026-10-26) — Slices: 새 하루 시작 시각 앞쪽 할 일이 지난 것으로 켜지던 문제 수정
- **v1.66** (2026-10-26) — 앞날 계획에 할 일 메모 쓰기·Today로 넘기기 / 계획·템플릿 첫 로딩 수정
- **v1.65** (2026-10-26) — 캘린더 Timetable에 할 일 세부 일정 표시(길면 펼치기)
- **v1.64** (2026-10-26) — Claude 연동(MCP 서버): Claude Code에서 Today·계획·캘린더·저널 읽고 정리
- **v1.63** (2026-10-25) — 5일 동안 Today에 작업 추가가 없으면 자동 내보내기, 설정 → Expired 목록
- **v1.62** (2026-10-25) — Chat 기능 삭제(메뉴·설정·규칙 페이지 포함)
- **v1.61** (2026-10-25) — Today 인사말과 다이얼 겹침 수정(창 크기에 맞춤)
- **v1.60** (2026-10-24) — 진행 중 아이콘 날아옴 수정, 상태 아이콘 애니메이션 차분하게
- **v1.59** (2026-10-24) — 상태 아이콘 제자리 애니메이션 / 상태는 고르면 바로 저장
- **v1.58** (2026-10-24) — 상태 아이콘 바뀜 애니메이션(이전 아이콘이 사라지며 새 아이콘 등장)
- **v1.57** (2026-10-24) — 상태 배지가 바뀔 때 애니메이션
- **v1.56** (2026-10-24) — 상태 바꾸기 애니메이션 / 상태 배지 / Notion 연동 삭제, 출석은 체크인한 날만
- **v1.55** (2026-10-24) — 할 일 상태 3단계(시작 전·진행 중·완료)
- **v1.54** (2026-10-24) — 저널이 보던 페이지 기억
- **v1.53** (2026-10-24) — 이어지는 할 일 틈 없이 / 가운데 점: 미완료는 연하게
- **v1.52** (2026-10-24) — 조각 보기 안쪽 검은 선 제거
- **v1.51** (2026-10-24) — 카테고리 색을 아웃도어 장비 색으로
- **v1.50** (2026-10-24) — 전체 QA: 토요일 오늘 날짜 숫자 / 저널 제목 Enter로 본문 / 루트 번역
- **v1.49** (2026-10-24) — 펼친 개요에서 끌어 옮기기 수정 / 채팅 반응에 누가 눌렀는지 표시
- **v1.48** (2026-10-24) — 레일 페이지 끌어서 순서 바꾸기 / 가운데 선 위쪽 페이지는 휠·스와이프로 넘기기
- **v1.47** (2026-10-23) — 인사가 잘리지 않게 / 눌러서 문구 바꾸기 제거
- **v1.46** (2026-10-23) — 인사 글자 크게 / 왼쪽 서랍을 열면 인사도 같이 밀림 / 설정의 이름이 바로 반영
- **v1.45** (2026-10-23) — 캘린더 주 보기(7일 작은 다이얼) / 앞날 계획과 한 주 계획(템플릿으로 평일 한 번에) / Today 시간대별 인사 / 큰 파일 나누기
- **v1.44** (2026-10-22) — 다크 배경 더 어둡게 / Today 조각 보기의 지난 할 일이 빛나게
- **v1.43** (2026-10-22) — 설치한 PC 앱의 제목 표시줄에 페이지 탭과 진행도
- **v1.42** (2026-10-22) — 앱으로 설치(PWA): 홈 화면 아이콘, 앱 창, 오프라인으로 열기, 새 버전 카드
- **v1.41** (2026-10-22) — PDF에서 브라우저 날짜·제목·주소 줄 제거, 머리에는 Haru와 구분선만
- **v1.40** (2026-10-22) — 반 고르기·시간 고르기·이모지 창이 Safari·옛 브라우저에서 안 되던 문제
- **v1.39** (2026-10-22) — 다이얼 실수 Ctrl+Z(새 할 일 창 닫기·선택 풀기) / /변경사항·/요청도 변경요청으로
- **v1.38** (2026-10-22) — 학교 급식 넣기 / 시간표·급식 매일 자동 / 숨은 페이지 편집기로 입력이 가던 문제 / 뉴스 첫 넘김 끊김
- **v1.37** (2026-10-21) — Slices에서 모든 할 일 이름 표시
- **v1.36** (2026-10-21) — 편집 중인 할 일 이름이 Slices에서 빠지던 문제 / 설정의 Members와 Kick
- **v1.35** (2026-10-21) — 저널 폴더 줄의 버튼 겹침 수정
- **v1.34** (2026-10-21) — 입력할 때 완료 체크 애니메이션이 반복되던 문제 수정
- **v1.33** (2026-10-21) — /변경요청을 모든 계정에 열기
- **v1.32** (2026-10-21) — 채팅 명령어 목록과 사용 예시(/전체 /사진 /이모지 /그리기 /알림 /규칙 /변경요청)
- **v1.31** (2026-10-21) — 채팅의 /는 명령어 전용
- **v1.30** (2026-10-21) — 변경요청을 /변경요청 명령어로 / 아카이브에 Chat 사용 규칙 고정
- **v1.29** (2026-10-21) — 채팅 @변경요청 큐와 진행 상태 표시
- **v1.28** (2026-10-21) — Today에서 Ctrl+Z 되돌리기 / Ctrl+Shift+Z·Ctrl+Y 다시 하기
- **v1.27** (2026-10-20) — 첫 로딩 최적화(뉴스·지구본 데이터 나중에, 글꼴 비차단) / 시작 시 숨은 페이지 측정 제거 / 뉴스 넘김 멈춤 제거
- **v1.26** (2026-10-20) — 성능(클릭 반영 3~4배 빠르게, 쉴 때 CPU 절약, 서랍 흐림 끔) / 움직임 줄이기 설정 / 휴대폰 아래 탭 바 / 낮은 창·큰 화면 대응
- **v1.25** (2026-10-20) — 배포해도 노션 출석 기록 유지
- **v1.24** (2026-10-20) — 전체 QA: Me 버튼이 할 일 서랍 가림 / 정보 카드가 다이얼 가림 / 휴대폰 채팅 말풍선·높이 / 밝은 테마 선택 항목 / 중복 패치 노트
- **v1.23** (2026-10-20) — 채팅 그리기 Ctrl+Z·Ctrl+Shift+Z / 화면에 남던 예전 그림 정리
- **v1.22** (2026-10-20) — 채팅 하트·체크 반응 / 한 글자 입력 때 안내 문구가 남던 문제 수정
- **v1.21** (2026-10-20) — 아카이브 업데이트 공지 고정(관리자만 수정) / 안 읽은 댓글은 초록, 읽으면 회색 / 왼쪽 서랍 애니메이션 가볍게
- **v1.20** (2026-10-20) — @ALL 멘션 / 다른 사람 정보 카드(오늘·출석·최근 7일)
- **v1.19** (2026-10-20) — 채팅 그림이 메시지와 함께 스크롤 / 입력하면 안내 문구 즉시 사라짐
- **v1.18** (2026-10-20) — 채팅 알림(카드·소리·시스템 알림) / 채팅 위에 직접 그리기 / 백스페이스는 번호 먼저, 들여쓰기 나중
- **v1.17** (2026-10-20) — 채팅 디자인 되돌림 / 한글 입력 중 번호 백스페이스 수정
- **v1.16** (2026-10-20) — 채팅 서식·사진·이모지·새 디자인·공유 보드 / 인용(|)·콜아웃 / 애니메이션 끊김 수정
- **v1.15** (2026-10-20) — 탭 제목·아이콘에 안 읽은 표시 / 채팅 전부 왼쪽, 프로필·이름 표시, 말풍선 꼬리가 프로필을 가리킴
- **v1.14** (2026-10-20) — 읽는 글 선택·복사 / Ctrl+A·Delete는 Today에서만 / 글쓰기 칸 단축키 점검
- **v1.13** (2026-10-20) — 채팅방 추가 (아카이브 아래, 실시간, 안 읽음 점)
- **v1.12** (2026-10-19) — 댓글 수 버튼으로 댓글 펼치기·접기 / 새 댓글 애니메이션 / 올리기 실패 이유 표시
- **v1.11** (2026-10-19) — 편집기 버튼 밀림 / 위 경계 동작 / 경계 클릭 시 서랍 열림 수정 / 둥근 탭 아이콘 / 댓글 입력칸 정렬
- **v1.10** (2026-10-19) — 아카이브 댓글 / 패널 경계 끌어서 크기 조절 / 일기 트리로 통일 / 둥근 탭 아이콘
- **v1.9** (2026-10-19) — 일기 루트에 페이지 두기 (트리 맨 바깥, Root 탭, 끌어서·메뉴로 꺼내기)
- **v1.8** (2026-10-19) — 탭 제목 Haru 고정 / 다이얼 모양 로고(파비콘·홈 화면 아이콘)
- **v1.7** (2026-10-19) — 일기 @멘션 / 멘션된 공유 페이지 안 읽음 점(아카이브) / 나의 하루들 펼침·접힘 애니메이션
- **v1.6** (2026-10-19) — 나의 하루들 리디자인 / 일기 트리 보기 / 링크 로고 표시 / 사진 크기 조절 / 캘린더 메모 점 / 완료 버튼 제거 / 반 선택 디자인, 설정에 로그인 계정 표시
- **v1.5** (2026-10-19) — 좁은 칸 한글 이름 줄임 표시 수정 / 마우스를 올리면 전체 이름·시간 표시
- **v1.4** (2026-10-19) — 뉴스 출석 잔디가 서랍과 함께 부드럽게 크기 변경 / 왼쪽 서랍이 레일 속으로 접히며 닫힘 / 서랍 닫기 버튼 제거 / 패치노트 한국어 정리
- **v1.3** (2026-10-19) — 설정에 새 소식 추가 / 캘린더·휴대폰 레이아웃 수정 / 같은 이름 폴더 막음 / 편집기 완료 즉시 반영 / 번역 보충
- **v1.2** (2026-10-19) — 일기 사진이 글 사이에 들어감 / 완료 배지 애니메이션 / 오른쪽 창 Today 탭 고정 / 학교 시간표 반 오류 수정
- **v1.1** (2026-10-19) — 나의 하루들 통계, 페이지 고정, 일기 사진 / 학교 시간표 / 카테고리 추가 / Notion 출석 양방향 / 검색 제거
- **v1.0** (2026-10-18) — 초대 전용 계정, 공유 아카이브, 연결 화면, 출석 잔디 단순화

## Design

`design-references/` holds the research behind the look (refs.gallery picks, measured tokens, `DESIGN.md`).

## Credits

Icons: [Lucide](https://lucide.dev) (ISC).
