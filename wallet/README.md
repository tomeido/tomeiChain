# tomei Wallet

tomeiChain의 서명된 공증 기록을 주고받는 한국어 경량 지갑입니다. 전체 체인을 내려받지 않습니다. 데스크톱 앱과 Chrome 확장에서 같은 주소와 암호화 백업 형식을 씁니다. **비트코인이나 토큰을 보관하거나 전송할 수 없습니다.** Bitcoin Core의 지갑 파일, 복구 문구, 개인키를 입력하지 마세요.

[다운로드와 파일 확인](https://tomeido.github.io/tomeiChain/) · [GitHub 정식판 v1.0.0](https://github.com/tomeido/tomeiChain/releases/tag/wallet-v1.0.0) · [정식판 배포 기준](RELEASE.md) · [데이터 처리 안내](PRIVACY.md) · [기록과 검증 규칙](PROTOCOL.md)

## 받은 파일부터 확인하기

[한국어 검증 페이지](https://tomeido.github.io/tomeiChain/verify/#check) · [English verifier](https://tomeido.github.io/tomeiChain/verify/en/#check) · [주문서 예시](https://tomeido.github.io/tomeiChain/verify/)

받는 사람은 지갑을 설치할 필요가 없습니다. 원본 파일과 `.receipt.json`을 준비하고, 거래 ID와 체인 ID는 영수증과 별도로 확인하세요. 검증 페이지에서 영수증과 두 ID를 대조한 뒤 원본을 고르세요. HTML로 저장해 두면 오프라인에서도 열립니다. `.proof.json`은 거래 ID의 블록 포함 여부만 확인합니다.

보내는 사람은 **보내기 → 파일 해시**에서 서명하고, 확정된 거래의 **기록과 증명 저장**을 누릅니다. 파일과 영수증을 전달하고 두 ID와 검증 페이지 주소를 별도 경로로 알려 주세요. 정식판 1.0.0에서는 거래 상세에서 두 ID를 개별 복사합니다. 웹 검증기에서 파일 영수증을 검증하면 **검증한 기록 보기**에서 검증 주소와 두 ID를 한 번에 복사할 수 있습니다. 이 소스에서 새로 빌드한 지갑은 **받는 사람에게 검증 방법 알려 주기**에서 주소와 두 ID를 함께 복사할 수 있습니다. 받는 사람이 안내문 전체를 거래 ID 칸에 붙여넣으면 두 값이 표시됩니다. 출처와 내용을 확인한 후 검증하세요.

## 0.1.0에서 업데이트하기

1. 시험판에서 **설정 → 암호화 백업 저장**을 누릅니다. 백업 파일과 비밀번호를 따로 보관하고, **받기**에서 현재 주소를 확인합니다.
2. 앱을 잠그고 모든 창을 닫습니다. 데스크톱에서는 기존 사용자 데이터를 유지한 채 같은 앱을 업데이트합니다. Chrome은 기존 확장 폴더에 새 ZIP의 내용을 풀고 관리 화면에서 새로고침합니다. 기존 확장을 제거하지 마세요.
3. 정식판에서 이전 비밀번호로 잠금을 풀고 주소를 대조합니다. **새 지갑 만들기**가 나타나면 새 지갑을 만들기 전에 사용자 계정, 프로필, 설치 폴더를 확인하세요.
4. **설정 → 저장한 백업 확인**에서 기존 백업과 저장 당시 비밀번호를 입력합니다. 주소가 맞는지 확인한 다음 최신 백업을 별도 파일로 저장합니다.

지갑 파일 형식은 `tomei.wallet.v1`을 유지합니다. 이전 버전은 [시험판 릴리스](https://github.com/tomeido/tomeiChain/releases/tag/wallet-v0.1.0)에서 확인할 수 있습니다.

## 설치

| 환경 | 파일 | 설치 방법 |
|---|---|---|
| Windows x64 | [`tomei-wallet-1.0.0-windows-x64-setup.exe`](https://github.com/tomeido/tomeiChain/releases/download/wallet-v1.0.0/tomei-wallet-1.0.0-windows-x64-setup.exe) | 설치 마법사 실행. 시스템의 [Microsoft Edge WebView2](https://developer.microsoft.com/microsoft-edge/webview2/)를 이용합니다. |
| Windows x64 단일 실행 파일 | [`tomei-wallet-1.0.0-windows-x64.exe`](https://github.com/tomeido/tomeiChain/releases/download/wallet-v1.0.0/tomei-wallet-1.0.0-windows-x64.exe) | WebView2가 설치된 환경에서 바로 실행합니다. 지갑은 Windows 사용자 데이터에 저장됩니다. |
| Debian/Ubuntu x86-64 | [`tomei-wallet-1.0.0-linux-amd64.deb`](https://github.com/tomeido/tomeiChain/releases/download/wallet-v1.0.0/tomei-wallet-1.0.0-linux-amd64.deb) | 다운로드한 폴더에서 `sudo apt install ./tomei-wallet-1.0.0-linux-amd64.deb` 실행 후 앱 메뉴에서 엽니다. GTK 3과 WebKitGTK 4.1을 사용합니다. |
| macOS 13 이상 Apple Silicon·Intel | [`tomei-wallet-1.0.0-macos-universal.zip`](https://github.com/tomeido/tomeiChain/releases/download/wallet-v1.0.0/tomei-wallet-1.0.0-macos-universal.zip) | 압축을 풀고 `tomei Wallet.app`을 응용 프로그램 폴더로 옮깁니다. |
| Chrome 120 이상 | [`tomei-wallet-1.0.0-chrome.zip`](https://github.com/tomeido/tomeiChain/releases/download/wallet-v1.0.0/tomei-wallet-1.0.0-chrome.zip) | 아래 절차로 직접 로드합니다. |

Windows 배포본에는 게시자 인증서가 없습니다. macOS 패키지는 임시 서명으로 빌드했으며 Apple 공증을 받지 않았습니다. 운영체제가 실행을 차단할 수 있습니다. 이 경우 보호 기능은 켜 둔 채 소스에서 빌드하거나 다른 환경에서 실행하세요. 이 정식판은 프로젝트의 GitHub 배포본이며 외부 보안 감사를 받지 않았습니다.

설치하기 전에 [다운로드 페이지의 파일 확인](https://tomeido.github.io/tomeiChain/#check)에서 내려받은 설치 파일이나 ZIP을 선택하세요. 브라우저가 이 기기에서 파일을 읽고 릴리스의 [SHA256SUMS](https://github.com/tomeido/tomeiChain/releases/download/wallet-v1.0.0/SHA256SUMS)와 대조합니다.

직접 비교할 수도 있습니다. Linux는 `sha256sum 파일이름`, macOS는 `shasum -a 256 파일이름`, Windows PowerShell은 `Get-FileHash 파일이름 -Algorithm SHA256`으로 계산합니다. 해시가 다르면 실행하지 마세요.

[GitHub 빌드 출처 확인](RELEASE.md#다운로드한-설치-파일-검증)으로 파일이 어떤 저장소와 태그에서 만들어졌는지 확인할 수 있습니다.

### 크롬 확장 프로그램

1. ZIP을 계속 보관할 폴더에 풉니다. 폴더 바로 아래에 `manifest.json`이 있어야 합니다.
2. Chrome 주소창에 `chrome://extensions`를 입력합니다.
3. **개발자 모드**를 켜고 **압축해제된 확장 프로그램을 로드합니다**를 눌러 해당 폴더를 선택합니다.
4. 도구 모음의 확장 프로그램 메뉴에서 **tomei Wallet**을 고정하세요. 팝업 오른쪽 위의 화살표를 누르면 큰 탭이 열립니다.

Chrome 웹 스토어에 등록된 자동 업데이트 버전이 아닙니다. [Chrome의 압축 해제 설치 안내](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)를 참고하세요. 업데이트 전 백업을 저장하고 같은 폴더에 새 파일을 푼 뒤 확장 관리 화면에서 새로고침하세요. 폴더를 옮기거나 확장 프로그램을 삭제하면 기존 지갑에 접근하지 못할 수 있습니다.

## 첫 사용

1. **새 지갑 만들기**에서 다른 서비스에 쓰지 않는 긴 비밀번호를 입력합니다. 최소 12자입니다. 기기에서 Ed25519 키를 생성합니다.
2. **암호화 백업 저장**으로 `.wallet.json`을 저장하세요. 파일과 비밀번호를 각각 안전한 장소에 보관합니다. 분실한 비밀번호를 복구할 서버가 없습니다.
3. **받기**에서 `tomei1`으로 시작하는 주소나 QR 코드를 공유합니다. 별도 네트워크라면 체인 ID도 확인하세요. **개요 → 동기화**를 눌러 받은 기록을 조회합니다.
4. **보내기**에서 상대 주소를 입력하거나 **내 주소 사용**을 선택합니다. 공개 메시지 또는 파일 해시를 선택한 뒤 받는 주소, 공개될 내용과 노드를 검토합니다. 파일은 기기에서 SHA-256을 계산합니다. 파일 이름과 원본은 전송하지 않습니다.
5. 비밀번호로 서명을 승인합니다. 쓰기 토큰이 필요한 노드는 **노드 쓰기 토큰 사용**을 펼치세요. 노드는 접수 뒤에 블록을 생성합니다. 접수와 확정은 다릅니다. **검증 완료**를 확인하거나 나중에 **확정 확인**을 누르세요.
6. 거래 상세에서 **기록과 증명 저장**으로 서명과 본문을 포함하는 공개 영수증을 받습니다. **포함 증명 저장**은 거래 ID의 블록 포함 여부만 증명합니다. **검증** 화면에서 별도로 받은 거래 ID와 영수증 또는 증명 파일을 대조할 수 있습니다. 파일을 선택하면 검증 요청을 노드로 보내지 않습니다.

**주소, 시각, 서명, 메시지 또는 파일 해시는 공개됩니다.** 수신 주소를 넣어도 비밀 대화가 되지 않습니다. 전송한 기록은 지갑에서 삭제할 수 없습니다.

### 지갑을 열지 않고 기록 검증하기

시작 화면이나 잠금 화면에서 **오프라인 검증**을 선택하세요. 신뢰하는 경로로 전달받은 거래 ID와 영수증 또는 포함 증명 파일이 필요합니다. 기본 체인 ID는 공개 실험망입니다. 다른 네트워크라면 운영자로부터 별도로 확인한 값을 입력하세요. 파일 안에 적힌 값만 믿고 거래 ID나 체인 ID를 정하지 마세요.

영수증은 발신자 서명과 기록 원문, 블록 포함 여부를 함께 대조합니다. 포함 증명은 해당 거래 ID의 블록 포함 여부를 확인합니다. 네트워크 요청 없이 사용할 수 있습니다.

### 잠금과 이전

사용하지 않는 창은 5분 후 자동으로 잠깁니다. Chrome에서 자물쇠를 누르거나 비밀번호를 변경하면 같은 프로필에서 열어 둔 이 확장의 다른 탭과 팝업에도 잠금 신호를 보냅니다. 팝업을 닫으면 팝업 세션만 끝납니다. 다른 기기와 프로필은 각각 잠그세요.

**저장한 백업 확인**은 선택한 파일을 기기에서만 열어 주소와 보낸 기록 수를 확인합니다. 복원하거나 설정을 바꾸지 않습니다. 주소가 같아도 다른 시점에 저장한 파일은 현재 파일과 다를 수 있습니다. 비밀번호를 바꾸면 새 백업을 저장하세요. 이전 백업은 당시 비밀번호로 계속 열립니다.

지갑이 없는 앱이나 새 브라우저 프로필에서 **백업 파일로 복원**을 선택하고 백업과 그 비밀번호를 입력합니다. 기존 지갑을 자동으로 대체하지 않습니다. 복원 후 기존 주소와 일치하는지 확인하세요. 네트워크는 공개 실험망으로 시작합니다. 개인 노드는 설정에서 다시 선택합니다.

보낸 기록은 전체 네트워크를 합쳐 최대 100건을 기기에 보관합니다. 접수 여부를 모르는 요청을 우선 보관합니다. 거래 ID가 없는 요청은 상세 화면의 **미확인 요청 정리**에서 지울 수 있습니다. 해당 기기에서 재시도할 수 없게 되며 네트워크에 이미 제출된 기록은 그대로 남습니다. 백업 시점 이후의 보낸 내역은 다른 기기에 자동으로 복제되지 않습니다. 받은 내역은 노드에서 다시 조회합니다. 중요한 기록은 영수증을 별도로 저장하세요.

## 네트워크와 한계

기본값은 [저장소에서 지정한 공개 v1 실험망](../README.md#공개-네트워크에-참여하기)입니다. 운영자의 허용 정책에 따라 쓰기가 거부될 수 있습니다. 공개 노드는 시험용이고 서비스 지속 여부를 보장하지 않습니다.

개인 노드는 **설정 → 네트워크**에 HTTPS 기본 URL과 신뢰할 수 있는 별도 경로로 확인한 체인 ID를 입력합니다. 로컬 주소는 `http://127.0.0.1:8642` 또는 `http://localhost:8642`도 허용합니다. 기본 URL에 경로 접두사를 포함할 수 있습니다. 노드가 지갑의 교차 출처 요청을 허용해야 합니다. 표준 노드의 CORS 설정을 유지하세요. 브라우저에서 로컬 네트워크 권한이 필요한 경우 연결 대상을 확인하세요.

- 서명된 체크포인트와 고정된 체인 ID를 대조합니다. 읽기 전용 복제 노드에서는 조회와 검증만 됩니다.
- 발신자 서명은 지갑이 검사합니다. 코어의 일반 트랜잭션 제출 기능은 발신자 서명을 보장하지 않습니다.
- 검증은 개별 기록의 포함 여부를 확인합니다. 노드는 목록에서 항목을 생략하거나 뒤처진 블록을 제공할 수 있습니다. 전체 이력, 최신성, 보존 기간이나 실제 사람의 신원은 보장하지 않습니다.
- 증명 API가 없는 구버전 v1 노드는 관련 서명 블록 한 개를 최대 2 MiB까지 읽습니다. 블록이 크면 증명 API가 있는 같은 체인의 노드로 전환하세요.
- 전송이 끊기면 보낸 기록 상세에서 **다시 제출**을 선택하세요. 저장한 서명과 멱등 태그를 재사용합니다. 새로 작성해 서명하면 다른 기록이 됩니다.

## 소스에서 빌드

Node.js 24, Python 3, Rust 1.96.1과 [Tauri 2 플랫폼 의존성](https://v2.tauri.app/start/prerequisites/)이 필요합니다. 저장소 루트에서 시작합니다.

```bash
cd wallet
npm ci --ignore-scripts
npm run build
npm run package
npm run desktop -- --ci --bundles deb -- --locked
```

Chrome 폴더는 `dist/chrome`, ZIP은 `artifacts`, 데스크톱 산출물은 `src-tauri/target/release`입니다. 각 OS의 빌드 명령은 [지갑 빌드 워크플로](../.github/workflows/wallet.yml)를 참고하세요. 앱에 외부 스크립트를 로드하지 않습니다.

```bash
# wallet/ 디렉터리에서 실행합니다.
cargo build --locked --manifest-path ../Cargo.toml
export TOMEI_BIN="$PWD/../target/debug/tomei-chain"
# v2 지원 노드만 선택해서 검사합니다.
if test -f ../src/network/quorum.rs; then export TOMEI_QUORUM=1; fi
npm test
node_modules/.bin/playwright install chromium --no-shell
npm run test:browser
cargo test --locked --manifest-path src-tauri/Cargo.toml --release
```

브라우저 검사는 Linux에서 빈 Chromium 프로필과 임시 노드를 사용합니다. 개인 지갑이나 운영 DB에 접근하지 않습니다. 정식판 이전 검사는 [시험판 업그레이드 검사](RELEASE.md#시험판-업그레이드-검사)를 참고하세요. 네이티브 검사는 워크플로의 WebKitGTK와 WebView2 실행 단계를 참고하세요.
