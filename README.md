# tomeiChain

**[설치 없이 체험하기](https://tomeido.github.io/tomeiChain/verify/) · [받은 영수증 검증하기](https://tomeido.github.io/tomeiChain/verify/#check) · [English](README.en.md)**

보낸 사람이 서명한 파일과 내가 받은 파일이 같은지 확인하세요. tomeiChain은 파일의 SHA-256 해시와 서명을 기록하는 오픈소스 데이터 공증 체인입니다. **영수증과 원본을 대조할 때 파일은 기기 밖으로 나가지 않습니다.** 받는 사람은 지갑, 계정, 토큰이나 노드가 필요 없습니다.

[![수량을 120부에서 170부로 바꾼 주문서를 검증하는 예시](wallet/verify/preview-ko.png)](https://tomeido.github.io/tomeiChain/verify/)

[포스터 주문서 예시](https://tomeido.github.io/tomeiChain/verify/)에서 **170부로 바꾸기**를 눌러 보세요. 파일 이름과 크기는 같아도 숫자 하나가 바뀌면 대조 결과가 달라집니다. 서명된 예시 영수증은 임시 체인에서 만들었습니다.

## 받은 파일 확인하기

1. 보낸 사람에게 원본 파일과 `.receipt.json` 영수증을 받습니다. **거래 ID와 체인 ID는 별도의 신뢰할 수 있는 경로로 확인**하세요.
2. [내 영수증 검증](https://tomeido.github.io/tomeiChain/verify/#check)에서 영수증을 선택하고 거래 ID를 입력하세요. 기본값은 공개 실험망입니다. 다른 네트워크라면 **체인 ID 확인·변경**을 열어 값을 바꾸세요.
3. **검증하기**를 누른 뒤 받은 파일을 고르세요. **검증한 기록 보기**에서 보낸 주소도 따로 대조하세요. 영수증이 유효해도 선택한 파일이 다를 수 있습니다.

**오프라인용 HTML 저장**으로 검증 페이지를 보관해 두면 인터넷 연결 없이 다시 확인할 수 있습니다. `.proof.json`만으로는 거래 ID의 블록 포함 여부까지만 확인합니다. 파일 대조에는 파일 해시 영수증이 필요합니다.

[파일 검증 의견 남기기](https://github.com/tomeido/tomeiChain/issues/new?template=file-check.md) · 공개 이슈에는 실제 파일, 영수증이나 ID를 올리지 마세요. 예시 주문서로 재현한 내용을 알려 주세요.

## 파일 보내기

[tomei Wallet 다운로드](https://tomeido.github.io/tomeiChain/) · [정식판 v1.0.0](https://github.com/tomeido/tomeiChain/releases/tag/wallet-v1.0.0) · [설치와 사용법](wallet/README.md) · [시험판에서 업데이트](wallet/README.md#010에서-업데이트하기) · [빌드 출처 확인](wallet/RELEASE.md#다운로드한-설치-파일-검증)

받는 사람에게 지갑이 없으면 **보내기 → 내 주소 사용 → 파일 해시**를 선택하세요. 상대방의 지갑 주소를 알고 있으면 해당 주소를 사용해도 됩니다. 기록이 확정되면 거래 내역에서 **기록과 증명 저장**을 눌러 영수증을 받으세요. 파일 원문은 전송하지 않지만 해시, 주소, 서명과 시각은 공개됩니다. 민감한 정보, 지갑 백업, 개인키를 공유하지 마세요.

- [파일과 함께 보낼 안내문과 QR](docs/share-files.md)을 복사해 사용하세요. 두 ID는 별도 경로로 보내세요.
- [개발자 예제](wallet/examples/README.md)에서 임시 로컬 노드로 파일 해시 서명, 기록 확정, 영수증 저장과 오프라인 검증을 실행할 수 있습니다.
- [블록 탐색기](https://domeido.asuscomm.com/tomei/explorer/)에서 공개 기록을 조회하거나 [읽기 전용 노드](#공개-네트워크에-참여하기)를 운영할 수 있습니다.

공개 실험망의 블록 서명자는 한 명입니다. 검증으로 보낸 사람의 실명, 정확한 시각이나 영구 보존을 보장할 수 없습니다. 비트코인과 토큰은 지원하지 않습니다.

## 노드 작동 방식

Rust와 내장 DB `sled`로 실행하는 경량 데이터 공증 체인입니다. 누구나 **독립적인 검증·보관 노드(follower)** 를 운영하고, 다른 노드에 검증 가능한 블록을 제공할 수 있습니다. HeartCritiqueEAS의 서명 번들과 mantis-cad의 블록 앵커를 저장합니다.

블록 생산은 현재 **단일 authority(시퀀서)** 가 담당합니다. follower는 고정한 authority 공개키로 Ed25519 서명을 검증하고, 블록 연결·해시·트랜잭션 ID·머클 루트를 검증한 뒤 자기 디스크에 저장합니다. 저장과 조회 경로를 여러 운영자에게 분산하는 구조이며, 다중 검증자 합의·리더 선출·PoS·자동 피어 검색은 구현하지 않았습니다. authority가 멈추면 기존 데이터 조회와 복제는 계속할 수 있지만 새로운 블록은 만들어지지 않습니다.

```text
앱 ── 쓰기 ──▶ authority ── 서명된 블록 ──▶ 운영자 A의 follower
                   │                              │
                   └───────────────▶ 운영자 B      └────▶ 운영자 C
                                        │                    │
                                   독립 저장·검증        독립 저장·검증
```

## 공개 네트워크에 참여하기

Docker Engine + Compose 또는 Docker Desktop, Git이 필요합니다. Windows에서는 Docker Desktop의 Linux 컨테이너를 사용하세요. 이미 실행 중인 노드의 데이터 디렉토리를 공유하지 말고 자신의 저장소를 사용합니다.

```bash
git clone https://github.com/tomeido/tomeiChain.git
cd tomeiChain
cp .env.example .env
chmod 600 .env
docker compose up -d --build
docker compose logs --tail=60 -f node
```

기본 설정은 공개 네트워크를 따르는 읽기 전용 follower입니다. 첫 실행은 Rust 바이너리 빌드와 기존 블록 다운로드에 시간이 걸립니다. HTTP 포트는 기본적으로 자신의 컴퓨터(`127.0.0.1:8642`)에서만 접근할 수 있습니다. 로컬 포트가 사용 중이면 `.env`의 `TOMEI_PORT`와 `TOMEI_PUBLIC_URL`을 바꾸세요.

공개 네트워크의 신뢰 기준:

| 항목 | 값 |
|---|---|
| 최초 피어 | `https://domeido.asuscomm.com/tomei` |
| authority 공개키 | `50b488f64c96f7a2eb212cfdd24369da553eed25b71db162307cc92fa45e102e` |
| 체인 ID | `aed090c182a18553bff094afab7ba0d61ab7b1c689fdd488b52d680677521980` |
| 제네시스 해시 | `9119bc39359e97f82cd26426b8994f21c8dd19bb89daf75242679b34da095050` |

공개키는 **신뢰하는 배포본 또는 운영자에게 별도 경로로 확인한 값**을 사용해야 합니다. 아무 피어의 `/network/info`에서 받은 키를 자동으로 믿으면, 그 피어가 만든 다른 체인에 연결될 수 있습니다. 체인 ID는 authority 공개키와 제네시스로부터 결정되는 값이며 이름처럼 임의로 정하는 문자열이 아닙니다.

이 공개 서비스는 실험용 네트워크입니다. 쓰기 허용 여부와 인증 요구 사항은 운영자의 설정에 따라 달라집니다. 민감한 정보는 제출하지 마세요. 운영자가 권한을 분산한 합의 네트워크나 보존을 보증하는 메인넷으로 취급하면 안 됩니다.

### 동기화 확인

```bash
curl -fsS http://127.0.0.1:8642/health
curl -fsS http://127.0.0.1:8642/ready
curl -fsS http://127.0.0.1:8642/network/info
curl -fsS https://domeido.asuscomm.com/tomei/network/info
curl -fsS http://127.0.0.1:8642/verify
```

`/health`는 프로세스가 요청을 받는다는 뜻입니다. `/ready`와 `/status`의 `sync`로 동기화 상태를 확인하고, 로컬과 최신 피어의 `chain_id`, `height`, `tip_hash`를 비교하세요. 새 블록 생산 중에는 잠시 높이가 다를 수 있습니다. `/verify`는 전체 로컬 체인 무결성을 검사하므로 빈번한 상태 점검에는 `/health`와 `/network/info`를 쓰세요.

follower의 `/ready`는 검증된 피어와 동기화에 성공했고, 관측한 최대 피어 높이까지 따라잡았으며, 서명된 이력 충돌로 중단되지 않았을 때 `200`을 반환합니다. 마지막 성공의 유효 시간은 `max(60초, 설정된 동기화 간격 + 설정된 피어 수 × 20초 + 5초)`입니다. 동기화를 마친 상태에서 순차 피어 조회의 요청 타임아웃(각 20초)과 다음 점검 간격, 5초의 여유를 반영하므로 정상 60초 주기나 일부 피어의 응답 지연으로 준비 상태가 잘못 만료되는 것을 방지합니다.

이 시간 안에 성공이 갱신되지 않으면 `503`을 반환합니다. 기본 2초 간격·피어 1개에서는 기존 60초가 유지되며, 최대 설정인 60초 간격·피어 16개에서는 385초까지 기다립니다. 로컬보다 높은 검증된 체크포인트를 관측했거나 이력 충돌로 동기화가 중단되면 시간 여유와 관계없이 `503`입니다. 피어 오류가 `sync.last_error`에 남아 있어도 최근 성공과 높이 조건을 충족하면 준비 상태를 유지합니다.

한 피어에만 의존하지 않으려면 `.env`에 같은 체인을 제공하는 다른 운영자의 주소를 추가합니다.

```dotenv
TOMEI_PEERS=https://domeido.asuscomm.com/tomei,https://another-operator.example.com
```

설정을 바꾼 뒤 `docker compose up -d`로 적용합니다. 피어 주소는 자동 등록·검색되지 않습니다. follower도 검증된 서명을 그대로 재제공하므로 다른 follower의 피어가 될 수 있습니다. HTTP는 로컬 연결에 사용할 수 있고, 인터넷에 공개할 때는 HTTPS를 사용하세요.

### 다른 사람에게 내 노드 제공하기

본인 도메인을 서버에 연결하고 HTTPS reverse proxy로 `8642`를 연결하세요. 같은 호스트에서 실행하는 Caddy 예제가 [deploy/Caddyfile.example](deploy/Caddyfile.example)에 있습니다. Docker 컨테이너에서 실행하는 프록시는 별도의 Docker 네트워크 또는 호스트 게이트웨이 연결을 설정해야 합니다. 기본 `127.0.0.1` 바인딩은 다른 컨테이너의 루프백 주소가 아닙니다.

`.env`의 `TOMEI_PUBLIC_URL`을 본인 HTTPS 주소로 바꾸고, 다음 정보를 함께 공유하면 다른 사람이 피어로 추가할 수 있습니다.

- 공개 HTTPS 기본 URL
- 같은 네트워크의 authority 공개키와 체인 ID
- `/network/info`에서 확인한 현재 높이

follower는 `/tx`, `/upload`, `/api/blocks` 쓰기를 `403`으로 거부합니다. 공증을 새로 제출하는 앱은 authority의 쓰기 경로를 사용해야 합니다. 네트워크 주소에 접두사(`/tomei` 등)가 있어도 피어 URL에 그대로 포함하면 됩니다.

## 블록 탐색기

공개 탐색기: **[tomei Explorer](https://domeido.asuscomm.com/tomei/explorer/)**

각 노드는 `/explorer/`에서 같은 읽기 전용 탐색기를 제공합니다. 로컬 노드는
`http://127.0.0.1:8642/explorer/`로 열 수 있습니다. HTML·JavaScript·CSS를 Rust
바이너리에 포함하므로 별도 Node.js 서버, 프런트엔드 빌드 또는 외부 데이터베이스가
필요하지 않습니다. `/tomei` 같은 reverse proxy 접두사도 지원합니다.

- 최신 블록 높이, 확정·대기 트랜잭션 수, 노드 역할과 동기화 상태를 한눈에 확인합니다.
- 최근 6개 블록의 트랜잭션 수와 공증 데이터 크기를 비교하고, 차트에서 해당 블록을 열 수 있습니다.
- 화면을 보고 있는 동안 15초마다 상태를 확인합니다. 새 블록이 없으면 최근 블록·트랜잭션 목록을 다시 요청하지 않습니다.
- 블록 높이·블록 해시·트랜잭션 ID·네임스페이스 이름을 검색할 수 있습니다.
- 블록과 트랜잭션 상세, 원문 payload, 태그, authority 체크포인트 서명을 확인할 수 있습니다.
- 목록은 커서로 페이지를 이동하며 네임스페이스별 공증 기록을 조회할 수 있습니다.

블록은 제출할 트랜잭션이 있을 때 생성되므로 마지막 블록이 오래되어도 노드 장애를
의미하지 않습니다. 화면의 체크포인트 서명 표시는 서명 데이터가 포함되었다는 뜻이며,
브라우저에서 독립적으로 암호학적 검증을 완료했다는 뜻은 아닙니다. 일반 트랜잭션의
`signature`는 앱 데이터입니다. 이 네트워크에는 토큰 잔액·가스비·PoS 검증자 지표가 없습니다.

탐색기 API는 다음과 같습니다. `limit`은 `1..100`이며 기본값은 `20`입니다.

| 요청 | 설명 |
|---|---|
| `GET /explorer/api/blocks?before=H&limit=20` | 최신순 블록 요약. `before` 높이는 제외 |
| `GET /explorer/api/transactions?cursor=H:I&limit=20` | 최신순 확정 트랜잭션 요약. `namespace`로 필터 가능 |
| `GET /explorer/api/namespaces?cursor=NAME&limit=20` | 이름순 네임스페이스와 누적 공증 건수 |
| `GET /explorer/api/search?q=VALUE` | 블록 높이·해시, 트랜잭션 ID 또는 정확한 네임스페이스 이름 검색 |

목록 응답은 `{items, total, next_cursor}` 형식이며 마지막 페이지는
`next_cursor: null`입니다. 커서는 반환된 값을 URL 인코딩해 그대로 사용하세요.
목록에는 대용량 payload 대신 크기 등 요약만 포함합니다. 기존 `/block/{height}`,
`/tx/{id}`, `/network/block/{height}` API에서 원문과 서명을 조회할 수 있습니다.
탐색기 인덱스는 기존 sled 저장소에서 블록을 읽어 점진적으로 생성합니다. 밀린 블록이
많으면 일시적으로 `503`을 반환할 수 있으며 클라이언트는 잠시 후 재시도해야 합니다.
탐색기는 체인 기록을 수정하거나 새 트랜잭션을 제출하지 않습니다.

프런트엔드를 수정하면 바이너리를 다시 빌드하고 노드를 재시작합니다. Docker는
`docker compose up -d --build`로 갱신합니다. systemd는 `./build.sh` 완료 후
`systemctl --user restart tomei-chain`으로 갱신할 수 있습니다. 운영 환경을 변경하기
전에 임시 체인을 사용하는 다음 검사를 실행하세요.

```bash
python3 scripts/smoke-explorer.py --binary target/release/tomei-chain
```

Python Playwright와 Chromium이 설치된 환경에서는 위 명령에 `--browser`를 붙이면
브라우저의 자동 갱신 요청 횟수, 새 블록 표시, 차트에서 블록 상세로 이동하는 동작까지 검사합니다.

## 새 독립 체인 만들기

새 authority를 만드는 것은 공개 체인에 검증자로 참가하는 동작이 아닙니다. **별도의 키와 체인을 생성**합니다. 기존 follower와 분리된 Compose 프로젝트·볼륨을 사용하세요.

```bash
cp .env.authority.example .env.authority
chmod 600 .env.authority
# 외부 쓰기를 허용하려면 .env.authority에 TOMEI_WRITE_TOKEN을 설정합니다.
# 예: openssl rand -hex 32 로 생성한 값을 사용하세요.
docker compose --env-file .env.authority --project-name my-tomei-chain up -d --build
curl -fsS http://127.0.0.1:8642/network/info
```

같은 컴퓨터에서 공개 follower와 함께 운영한다면 `.env.authority`의 `TOMEI_PORT`와 `TOMEI_PUBLIC_URL`을 다른 포트로 바꿔야 합니다. 최초 실행 때 `authority.key`가 데이터 볼륨에 생성되며 파일 권한은 `0600`입니다. **이 개인키를 follower에게 배포하지 마세요.** 공개키와 체인 ID만 전달하면 됩니다. 개인키를 잃거나 교체하면 같은 네트워크 identity로 블록을 계속 서명할 수 없습니다.

authority에 `TOMEI_WRITE_TOKEN`을 설정하면 모든 POST 요청에 `Authorization: Bearer <token>`이 필요합니다. 토큰을 설정하지 않은 authority는 누구나 쓰기를 요청할 수 있으므로, 공개 읽기 프록시 예제나 신뢰하는 사설 네트워크를 사용하세요. 기존 앱이 인증 헤더를 보낼 수 없다면 앱 전용 프록시/사설 접속 경로를 구성해야 합니다.

## 실행·설정

호스트에 Rust stable과 C 링커가 설치되어 있으면 직접 빌드할 수도 있습니다.

```bash
cargo build --release --locked
cargo test --locked
python3 scripts/smoke-network.py --binary target/release/tomei-chain
```

C 툴체인이 없는 Linux 호스트에서는 `./build.sh`와 `./build.sh test`로 Docker 안에서 빌드·검사할 수 있습니다. 바이너리는 기존 배포 호환을 위해 role 생략 시 authority로 실행됩니다. 직접 follower를 운영할 때는 아래 환경변수를 **명시적으로 설정**하세요. Compose와 Docker 이미지의 기본 role은 follower입니다.

| 변수 | 기본값 / 용도 |
|---|---|
| `TOMEI_NODE_ROLE` | 바이너리 `authority`, Docker/Compose `follower` |
| `TOMEI_PEERS` | follower 필수. 쉼표로 구분한 HTTP(S) 기본 URL |
| `TOMEI_AUTHORITY_PUBLIC_KEY` | follower 필수. 신뢰하는 authority의 64자리 16진수 공개키 |
| `TOMEI_CHAIN_ID` | 선택적 네트워크 고정값. `/network/info`의 체인 ID와 일치해야 함 |
| `TOMEI_AUTHORITY_KEY_FILE` | authority 개인키 경로. 기본 `<data_dir>/authority.key` |
| `TOMEI_SYNC_INTERVAL_MS` | `2000`, follower의 피어 점검 간격. 허용 범위 `250..60000` |
| `TOMEI_DATA_DIR` | 바이너리 `./tomei-data`, 컨테이너 `/var/lib/tomei-chain` |
| `TOMEI_ADDR` | 바이너리 `127.0.0.1:8642`, 컨테이너 `0.0.0.0:8642` |
| `TOMEI_MANTIS_ADDR` | 바이너리 `127.0.0.1:7878`, Compose `off` |
| `TOMEI_PUBLIC_URL` | `/upload` 번들 조회 URL의 기본 주소 |
| `TOMEI_WRITE_TOKEN` | 선택적 authority POST Bearer 토큰 |
| `TOMEI_BLOCK_INTERVAL_MS` | `2000`, authority 블록 생산 주기 |
| `TOMEI_BATCH` | `100`, 즉시 블록 생산을 요청하는 멤풀 개수 |
| `TOMEI_BIND_IP` / `TOMEI_PORT` | Compose 전용. 호스트 기본 `127.0.0.1:8642` |

사용자 systemd 예제는 [deploy/tomei-chain.service](deploy/tomei-chain.service)입니다. 바이너리가 `~/tomeiChain/target/release/tomei-chain`에 있는 것을 전제로 하며, 다른 설치 경로는 서비스 파일을 조정하세요.

```bash
mkdir -p ~/.config/systemd/user ~/.config/tomei-chain ~/.local/share/tomei-chain
cp .env.example ~/.config/tomei-chain/node.env
chmod 600 ~/.config/tomei-chain/node.env
cp deploy/tomei-chain.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now tomei-chain
journalctl --user -u tomei-chain -n 60 --no-pager
```

로그아웃 후에도 실행하려면 호스트 관리자가 `loginctl enable-linger <사용자명>`을 설정할 수 있습니다. systemd와 Compose가 같은 포트나 데이터 디렉토리를 사용하도록 동시에 실행하지 마세요.

### 업데이트와 데이터 보존

```bash
git pull --ff-only
docker compose up -d --build
docker compose ps
```

데이터는 Compose의 `node-data` 볼륨에 남습니다. `docker compose down`은 볼륨을 지우지 않지만 `docker compose down --volumes`는 체인과 authority 개인키를 삭제합니다. 데이터는 자동으로 잘리거나 외부 저장소에 백업되지 않으므로 디스크 사용량을 점검하세요.

일관된 백업은 노드를 정지한 다음 데이터 전체를 복사해야 합니다.

```bash
mkdir -p backups
chmod 700 backups
docker compose stop node
docker compose cp node:/var/lib/tomei-chain ./backups/node-data
docker compose start node
```

덮어쓰기를 피하도록 백업마다 새 경로를 사용하세요. authority 백업에는 개인키가 포함되므로 비공개로 보관합니다. 컨테이너에 복구한 데이터는 UID/GID `10001:10001`이 읽고 쓸 수 있어야 합니다. 잘못된 키·체인 ID로 기존 데이터 디렉토리를 재사용하지 마세요. follower는 데이터가 없어도 올바른 피어와 공개키로 다시 동기화할 수 있습니다.

## HTTP 계약

| 요청 | 설명 |
|---|---|
| `GET /health` | 프로세스 생존 확인. 동기화 완료를 의미하지 않음 |
| `GET /ready` | 동기화 준비 상태. 준비되지 않은 follower는 `503` |
| `GET /network/info` | 프로토콜, role, 체인 ID, 제네시스, 공개키, 높이, 팁, 서명된 체크포인트 |
| `GET /network/block/{height}` | 원본 블록과 authority의 Ed25519 체크포인트 서명 |
| `GET /status` | 로컬 체인·멤풀·mantis 상태 |
| `GET /block/latest`, `GET /block/{height}` | 코어 블록 조회 |
| `GET /tx/{id}` | 트랜잭션 확정 여부와 위치 |
| `GET /ns/{namespace}` | 네임스페이스의 최신 공증 상태 |
| `GET /verify` | 로컬 코어 체인 전체 무결성 검사 |
| `POST /tx` | authority에 `{namespace, payload, signature?, tags?}` 제출 |
| `POST /upload` | HeartCritiqueEAS 번들 저장 후 커밋 확인 |
| `GET /bundle/{txId}` | 번들 원문. 동기화된 follower에서도 제공 |
| `GET /wallet` | uploader 호환 응답 |
| `GET /api/info`, `GET /api/blocks?from=N` | authority의 별도 mantis 체인 조회. follower는 미지원 `503` |
| `POST /api/blocks` | authority의 mantis fast-forward 병합 |

`payload`는 문자열이며 `tags`는 `[["키", "값"], …]`입니다. 태그는 first-wins 멱등 인덱스입니다. 트랜잭션 ID에는 제출 시각도 포함되므로 같은 내용을 나중에 다시 보내면 같은 ID가 보장되지 않습니다. 앱 멱등 처리는 태그를 사용하세요. 범용 트랜잭션의 `signature` 필드는 앱 데이터이며 코어가 제출자 서명을 검증하는 기능은 아닙니다. 네트워크 블록의 authority 서명은 별도로 검증합니다.

HeartCritiqueEAS는 `UPLOADER_URL`을 authority 쓰기 주소로 설정합니다. 번들 URL 호스트는 앱의 게이트웨이 허용 목록에도 등록해야 합니다. `permanent:true`는 기존 uploader 응답 호환 필드이며 Arweave 저장이나 영구 보존 보증이 아닙니다. 실제 보존은 노드 운영과 백업에 달려 있습니다.

mantis 어댑터는 원본 JSON 바이트, sha256 해시, Ed25519 서명과 fast-forward 규칙을 검사합니다. 전체 CAD 그래프 재실행 검증은 하지 않습니다. **코어 네트워크가 복제하는 것은 mantis 앵커 트랜잭션이며 별도 `mantis_blocks` 데이터베이스는 복제하지 않습니다.** follower의 `/api/info`와 `/api/blocks`는 지원하지 않음을 알리는 `503`을 반환합니다. follower를 mantis 원본 체인의 완전한 복제본으로 사용하면 안 됩니다.

시작 시 저장된 mantis 이력을 순차 검증합니다. 정식 제네시스, 저장 키와 index의 연속성, prev_hash 연결, 해시·서명·op 형식, 실제 블록 수와 head 메타가 모두 일치해야 시작합니다. 중간 블록 누락·변조나 헤드 메타 손상은 무결성 오류로 시작을 중단하며, 남아 있는 이력을 제네시스로 덮어쓰거나 자동 복구하지 않습니다. 검증은 원본 JSON 바이트를 보존하며 이력 전체를 메모리에 적재하지 않지만, 시작 시간은 저장 이력에 비례해 늘어납니다.

`POST /api/blocks`의 `200 {"len":N,"appended":K}`는 mantis 원본 병합 성공을 뜻하며 코어 감사 앵커의 접수·확정을 보장하지 않습니다. 새 블록의 원본·head를 저장할 때 앵커 트랜잭션도 영속 `mantis_outbox`에 원자적으로 기록합니다. 멤풀 포화(`PoolFull`) 등으로 앵커 제출이 실패하면 블록 index와 hash를 포함한 경고를 기록하고 원본 병합은 유지합니다. authority의 블록 생산 루프는 한 번에 최대 500개 outbox 항목을 주기적으로 재시도하므로, 용량 회복이나 재시작 후에도 다시 POST할 필요가 없습니다. 재시도는 최초 트랜잭션의 시각·ID를 보존하며, outbox 항목은 코어 블록 확정과 함께 원자적으로 제거됩니다.

이 복구는 outbox 도입 후 새로 병합한 블록에 적용됩니다. 이전 버전에서 이미 누락된 앵커를 소급 생성하지 않습니다. 코어 페이로드 크기 제한을 넘는 앵커처럼 일시적 포화가 아닌 오류는 경고와 outbox 항목을 남기며, 자동 재시도만으로 해결되지 않습니다. 기존 원본 JSON·앵커 payload·빈 tags 형식과 해시 규칙은 유지됩니다.

## 검증과 현재 범위

CI에서 포맷 검사, Rust 테스트, Clippy, 실제 프로세스 네트워크 테스트와 Docker 빌드를 실행합니다. [scripts/smoke-network.py](scripts/smoke-network.py)는 임시 디렉토리와 루프백 포트를 사용하여 운영 데이터에 접근하지 않습니다. authority → follower → follower 복제, 쓰기 인증·읽기 전용 정책, 재시작 후 복구, 변조 피어 거부, authority 정지 후 다른 follower를 통한 신규 복제를 검사합니다.

[tests/network_readiness.rs](tests/network_readiness.rs)는 임시 DB와 루프백에서 실제 데몬을 실행하여 60초 동기화 간격과 무응답 피어가 함께 있을 때의 준비 상태 유지·성공 갱신, 모든 피어와 연결이 끊긴 follower의 stale `503`과 `/health` 응답을 검사합니다. `./build.sh test`와 `./build.sh test network`에 포함되며, 실제 시간 경과를 검증하므로 실행에 최소 약 80초가 필요합니다.

캐시된 빌드 산출물을 다른 컨테이너 경로에 마운트해도, 실행 중인 테스트와 같은 Cargo 빌드 디렉토리에서 데몬을 찾습니다.

현재 프로토콜은 하나의 authority 공개키를 신뢰합니다. 서명은 피어의 데이터 위조를 막지만 authority 자체의 검열·서로 다른 포크 서명·키 탈취를 합의로 해결하지는 못합니다. 자동 권한 교체, 다중 authority 합의, 슬래싱, 보상 토큰은 포함하지 않습니다. 실제 다중 검증자 블록 생산은 이 운영 분산 단계 위에 별도의 합의·권한 변경 프로토콜을 설계해야 합니다.

기존 단일 노드 데이터베이스를 authority로 처음 업그레이드하면 저장된 체인을 검증하고 새 authority 키로 기존 블록의 체크포인트를 생성합니다. 이는 업그레이드 시점에 보유한 이력에 대한 서명이며, 과거부터 여러 노드가 이력을 검증했다는 증거는 아닙니다.
