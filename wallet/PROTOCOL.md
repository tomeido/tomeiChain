# tomei Wallet v1 상호운용 규칙

이 규칙은 기존 tomeiChain의 일반 `POST /tx`에 적용하는 지갑용 데이터 형식입니다. 노드의 합의 규칙이나 일반 트랜잭션 형식은 그대로 유지합니다. 지갑 이외의 범용 클라이언트도 같은 네임스페이스에 기록을 올릴 수 있으므로, 수신자는 각 기록을 직접 검증합니다.

## 주소와 서명

- 주소는 32바이트 Ed25519 공개키를 Bech32m으로 인코딩한 소문자 64자 문자열입니다. HRP는 `tomei`입니다. 공개키의 8비트 바이트를 5비트 워드로 바꾸고 별도 버전 워드를 붙이지 않습니다.
- 주소는 여러 체인에서 같을 수 있습니다. 서명 메시지에 체인 ID를 포함합니다. 해시와 서명은 모두 소문자 16진수입니다.
- 서명할 바이트는 다음 배열을 공백 없는 JavaScript `JSON.stringify`로 직렬화한 UTF-8입니다. `nonce`는 새 기록마다 기기에서 생성한 16바이트 난수의 32자 16진수입니다. `created`는 서명자가 제공한 Unix 밀리초입니다.

```js
const fields = ["tomei-wallet-v1", chainId, nonce, created, from, to, kind, content]
const signature = hex(ed25519.sign(utf8(JSON.stringify(fields)), seed))
const payload = JSON.stringify([...fields, signature])
const request = {
  namespace: "tomei-wallet-v1." + to,
  payload,
  signature,
  tags: [["tomei-wallet-v1", hex(blake3(utf8(payload)))]]
}
```

`kind`는 공개 문자열 `text` 또는 소문자 64자리 파일 해시 `sha256`입니다. 본문은 UTF-8 기준 1~1,024바이트이며 공백만 있는 메시지, 잘못된 유니코드 및 일부 제어 문자는 거부합니다. 정확한 입력 규칙은 [record.ts](src/record.ts)에 있습니다.

코어의 거래 ID 계산은 일반 `signature` 필드를 포함하지 않습니다. 지갑은 발신자 서명을 `payload`에도 포함해 거래 ID가 서명까지 반영하도록 합니다. 네임스페이스, 정규화한 페이로드, 두 서명 값과 멱등 태그가 모두 일치해야 합니다. 재시도는 저장한 요청을 그대로 제출합니다. 노드가 태그로 반환한 기존 거래도 원래 요청과 대조합니다.

## 수신과 증명

1. 신뢰하는 체인 ID를 별도로 고정합니다. [chain.ts](src/chain.ts)에서 고정 제네시스, 프로토콜 버전, 단일 서명자 또는 정렬된 검증자 키로 체인 ID를 다시 계산합니다.
2. `GET /network/info`의 체크포인트 서명과 높이, 블록 해시를 대조합니다. v1은 단일 Ed25519 서명, v2는 4~10명 중 3분의 2를 초과하는 서로 다른 검증자의 확정 서명이 필요합니다. v2 제네시스는 정해진 블록입니다.
3. `GET /explorer/api/transactions?namespace=tomei-wallet-v1.<주소>&limit=10`은 후보 목록입니다. 각 `/tx/{id}`의 원문에서 거래 ID를 재계산하고 발신자 서명, 수신 주소와 체인 ID를 확인합니다. 위조된 항목을 수신 기록으로 표시하지 않습니다.
4. `/network/proof/{id}`로 받은 헤더, 머클 경로와 체크포인트를 대조합니다. 해당 경로가 없는 구버전 v1에서만 `/network/block/{height}`의 거래 ID 목록으로 경로를 구성할 수 있습니다. 내려받은 블록에서 다른 거래의 원문 전체를 검증하지 않습니다.
5. 파일 검증에서도 사용자가 별도로 입력한 거래 ID와 현재 선택한 네트워크의 체인 ID를 사용합니다. `.proof.json`은 노드의 포함 증명과 같은 형식입니다. `.receipt.json`은 `{tx, proof}`이며 발신자 서명과 본문도 검증합니다. 일반 포함 증명으로 특정 본문이나 발신자를 확인했다고 표시하지 않습니다.

조회 API의 완전성, 최신 블록 여부, 블록 생성 시각의 정확성, 주소 소유자의 실명이나 자료의 영구 보존은 검증 범위 밖입니다. 중복 방지 태그는 재시도를 위한 것으로 스팸이나 다른 클라이언트의 재게시를 막지 않습니다.

## 암호화 백업

`tomei.wallet.v1` 백업은 `format`, `iterations`, `salt`, `iv`, `ciphertext` 다섯 필드의 JSON 파일입니다. 비밀번호 원문을 정규화하거나 잘라내지 않고 UTF-8로 사용합니다. PBKDF2-HMAC-SHA256 600,000회, 16바이트 임의 salt로 AES-256-GCM 키를 파생합니다. 저장마다 12바이트 IV를 새로 만들고 형식 이름의 UTF-8을 추가 인증 데이터로 지정합니다. salt와 IV는 16진수입니다. 암호문과 16바이트 인증 태그를 합쳐 Base64로 저장합니다.

평문은 Ed25519 시드 32바이트에 네트워크 설정 및 보낸 기록의 UTF-8 JSON을 붙인 값입니다. 설정을 신뢰하지 않고 복원 시 기본 공개 노드로 초기화합니다. 개인키 파일이나 비밀번호를 노드에 전송하지 않습니다. 구현은 [vault.ts](src/vault.ts)를 참조하세요. [OWASP 비밀번호 처리 지침](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)과 [Web Crypto AES-GCM 매개변수](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams)를 참고했습니다.

잠금 시 세션을 닫고 보유한 시드 버퍼를 덮어씁니다. 자바스크립트 메모리의 모든 사본이 즉시 소거된다고 보장할 수 없습니다. 악성 확장 프로그램, 손상된 기기 또는 백업과 비밀번호를 모두 가진 사람으로부터 지갑을 보호할 수 없습니다.
