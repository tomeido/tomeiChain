# tomei Wallet 1.0.0 배포 기준

2026년 12월 23일에 확인한 정식판의 배포 경로와 검증 방법입니다. 배포 단위는 GitHub 저장소 `tomeido/tomeiChain`의 `wallet-v1.0.0` 태그입니다. 지갑 버전은 체인 데몬의 버전과 따로 관리합니다. 공개 네트워크는 계속 단일 서명자가 운영하는 실험망입니다.

## 1.0.0 검증 결과

[원본 커밋](https://github.com/tomeido/tomeiChain/commit/e2256ad97bca67afa98528e73b098840d395ef3f) · [태그 빌드](https://github.com/tomeido/tomeiChain/actions/runs/51260967925) · [GitHub 출처 증명](https://github.com/tomeido/tomeiChain/attestations/85636241)

| 환경 | 확인한 내용 |
|---|---|
| [Windows x64](https://github.com/tomeido/tomeiChain/actions/runs/51260967925/job/158342739761) | 0.1.0에서 생성한 지갑을 설치판으로 열었습니다. 주소와 암호화 파일이 유지됐고 잠금과 잠금 해제가 작동했습니다. |
| [macOS](https://github.com/tomeido/tomeiChain/actions/runs/51260967925/job/158342740267) | 배포 ZIP을 풀어 앱 식별자와 버전, 임시 서명, x86_64·arm64 코드를 확인했습니다. Intel Mac에서 실행했습니다. Apple Silicon에서 직접 실행하거나 기존 지갑을 여는 과정은 확인하지 못했습니다. |
| [Linux와 Chrome](https://github.com/tomeido/tomeiChain/actions/runs/51260967925/job/158342740332) | 시험판에서 이전한 지갑의 주소와 기록을 대조했습니다. Chrome에서는 같은 폴더 업데이트와 새 프로필 복원이 모두 통과했습니다. |

별도의 임시 환경에서 Debian 12의 패키지 설치와 업데이트, Chrome 120·159의 확장 프로그램 동작, Chrome과 Linux 사이의 백업 이전도 확인했습니다. Chrome ZIP은 깨끗한 소스 사본에서 다시 빌드한 파일과 바이트 단위로 일치했습니다. 이 결과는 외부 보안 감사를 대신하지 않습니다.

## 배포 경로

| 경로 | 제공 방식 | 확인할 사항 |
|---|---|---|
| Windows x64 | NSIS 설치 프로그램과 단일 EXE | 게시자 인증서가 없습니다. [Microsoft SmartScreen](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)이나 조직 정책에 따라 실행이 제한될 수 있습니다. |
| macOS 13 이상 | Apple Silicon과 Intel용 실행 파일을 담은 범용 앱 ZIP | 임시 서명을 사용합니다. [Developer ID와 Apple 공증](https://v2.tauri.app/distribute/sign/macos/)은 적용되지 않았습니다. |
| Debian·Ubuntu x86-64 | GTK 3 및 WebKitGTK 4.1을 사용하는 DEB | 파일을 확인한 뒤 로컬 패키지로 설치합니다. 자동 갱신 저장소를 등록하지 않습니다. |
| Chrome 120 이상 | [압축을 푼 폴더를 직접 로드](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)하는 Manifest V3 확장 | 기존 설치 폴더를 보존하세요. 웹 스토어 심사와 자동 업데이트가 적용되지 않습니다. |

운영체제의 보호 기능을 해제하지 마세요. 설치가 차단되면 다른 지원 환경에서 사용하거나 검토한 소스로 직접 빌드하세요. GitHub 빌드 출처 확인은 어떤 저장소의 워크플로에서 파일이 나왔는지 검증하는 절차입니다. 운영체제의 게시자 신원 확인, 악성 코드 검사, 외부 보안 감사와는 목적이 다릅니다.

## 다운로드한 설치 파일 검증

1. [지갑 릴리스](https://github.com/tomeido/tomeiChain/releases/tag/wallet-v1.0.0)에서 필요한 설치 파일과 `SHA256SUMS`를 받습니다. 목록에는 Windows 두 파일, macOS ZIP, Linux DEB, Chrome ZIP의 해시가 들어 있습니다.
2. [파일 확인](https://tomeido.github.io/tomeiChain/#check)에서 선택한 파일을 기기에서 대조하거나 [설치 안내](README.md#설치)의 명령으로 확인합니다. 파일 이름과 값이 일치하지 않으면 실행하지 마세요.
3. 출처도 확인하려면 [GitHub CLI](https://cli.github.com/manual/gh_attestation_verify)에서 아래 예시의 파일명만 내려받은 파일로 바꿔 실행하세요. GitHub에 로그인한 최신 CLI가 필요할 수 있습니다. GitHub에서 검증 자료를 가져올 때 파일의 해시가 사용됩니다.

```sh
gh attestation verify tomei-wallet-1.0.0-chrome.zip --repo tomeido/tomeiChain --signer-workflow tomeido/tomeiChain/.github/workflows/wallet.yml --source-ref refs/tags/wallet-v1.0.0 --source-digest e2256ad97bca67afa98528e73b098840d395ef3f --deny-self-hosted-runners
```

`--source-digest`는 위 원본 커밋의 40자리 값입니다. 릴리스에 포함된 `tomei-wallet-1.0.0.sigstore.json`을 내려받아 `--bundle tomei-wallet-1.0.0.sigstore.json`으로 지정할 수도 있습니다. GitHub가 설명하는 [빌드 출처 증명](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations)의 검증 대상은 다섯 배포 파일과 해시 목록입니다. 스크린샷과 스토어 제출용 자료는 설치 파일이 아닙니다.

## 시험판 업그레이드 검사

- 데스크톱 앱 식별자, Chrome 저장소 이름, 주소와 서명 형식, `tomei.wallet.v1` 암호화 형식을 유지합니다. PBKDF2-HMAC-SHA-256 600,000회와 AES-256-GCM을 사용합니다. [OWASP 비밀번호 처리 지침](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)과 [암호화 저장 지침](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html)을 참고했습니다. 자세한 형식은 [상호운용 규칙](PROTOCOL.md)에 있습니다.
- [Chrome 업그레이드 검사](tests/upgrade.mjs)는 시험판에 임시 주소와 전송 대기 기록을 만든 뒤 같은 폴더에서 버전을 교체합니다. 별도의 빈 프로필에서는 시험판 백업을 복원합니다. 두 경우 모두 주소와 서명한 기록을 대조합니다.
- [Linux 앱 검사](tests/desktop.py)는 임시 데이터 폴더에서 시험판으로 기록을 제출하고, 새 버전이 같은 파일로 잠금을 해제한 뒤 기록과 블록 포함 여부를 다시 확인하는지 검사합니다.
- [Windows 검사](tests/windows.ps1)는 일회용 테스트 환경에서 시험판 EXE로 만든 지갑을 새 설치 프로그램으로 설치한 앱에서 엽니다. 주소와 암호화 파일이 그대로인지 확인하고 다시 잠근 뒤 엽니다.
- macOS에서는 배포용 ZIP을 풀어 앱 식별자, 버전, 임시 서명, 두 CPU 아키텍처를 확인하고 앱을 실행합니다. 기존 사용자의 지갑을 여는 과정은 macOS에서 자동 검사하지 않습니다.
- [브라우저 검사](tests/browser.mjs)는 다른 지갑의 백업과 잘못된 비밀번호를 거부하는지, 잠금 화면의 오프라인 검증이 노드에 접속하지 않는지, 다른 탭의 세션도 잠기는지 확인합니다. 사용자의 지갑이나 공개망에 쓰지 않습니다.

## 관리자를 위한 배포 절차

1. [소스 빌드와 테스트](README.md#소스에서-빌드)를 실행하고 의존성 잠금 파일과 권한 변경을 검토합니다. `npm audit`과 `cargo audit -f src-tauri/Cargo.lock`으로 알려진 문제를 확인합니다. 결과가 깨끗해도 미발견 취약점이 있을 수 있습니다.
2. 검토한 커밋에 새 `wallet-vX.Y.Z` 태그를 지정합니다. [지갑 워크플로](../.github/workflows/wallet.yml)를 태그에서 수동 실행합니다. 빌드 스크립트가 JavaScript, Rust, Tauri, 확장 프로그램의 버전을 태그와 비교합니다. 기본 macOS 실행 환경은 Intel입니다. [GitHub 실행 환경](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) 배정이 지연되거나 Apple Silicon에서 실행을 확인하려면 `apple_silicon_runner`를 선택해 같은 태그에서 실행하세요. 두 환경 모두 범용 ZIP을 만듭니다.
3. 세 운영체제 작업이 통과하면 별도 작업이 다섯 파일과 해시 목록에 대해 GitHub 출처 증명을 생성합니다. 빌드와 테스트에는 증명 발급 권한이 없습니다. 태그와 커밋을 지정한 검증까지 완료된 실행의 산출물만 사용합니다.
4. 릴리스 초안에서 모든 파일을 다시 내려받아 대조한 뒤 공개합니다. 다운로드 페이지 원본은 `wallet/downloads`, 영수증 검증기 원본은 `wallet/verify`에 있습니다. 링크, 크기, 해시, 도움말을 해당 릴리스와 맞추고 [검증 페이지 빌드·검사](verify/README.md)를 실행하세요. 두 페이지가 함께 들어 있는 `wallet/dist/site`의 내용만 GitHub Pages에 게시합니다. 이전 버전은 별도 태그로 보존합니다.
5. 결함이 확인되면 영향과 대응을 릴리스에 알리고, 다운로드 페이지에서 해당 버전의 배포를 중단합니다. 기존 태그나 파일을 바꾸지 않고 수정된 버전을 새 태그로 배포합니다. 복구하려는 사용자는 먼저 현재 백업과 주소를 따로 보관해야 합니다.

## 추가 배포 경로를 열 때

- Windows는 [코드 서명 준비 절차](https://v2.tauri.app/distribute/sign/windows/)에 따라 게시자 신원을 검증하고 앱과 설치 프로그램에 서명한 뒤 최종 파일의 해시를 다시 계산합니다.
- macOS는 Developer ID Application 서명과 [Apple 공증](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution)을 마친 뒤 다운로드한 앱을 새 환경에서 실행해 확인합니다.
- Chrome 웹 스토어는 [게시자 등록과 심사](https://developer.chrome.com/docs/webstore/publish)가 필요합니다. [현지 저장 데이터의 공개 요건](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)에 맞춰 [데이터 처리 안내](PRIVACY.md)와 대시보드 신고 내용을 대조합니다. 확장 ID가 다르면 수동 설치 버전의 저장소가 이어지지 않을 수 있으므로 이전하기 전에 백업을 확인합니다.

인증서, 개인키, 게시 계정 토큰, 실제 사용자 백업은 저장소나 공개 이슈에 첨부하지 마세요.
