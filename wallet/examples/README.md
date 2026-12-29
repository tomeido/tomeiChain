# 파일 영수증 예제

[설치 없이 체험](https://tomeido.github.io/tomeiChain/verify/) · [English](#english)

## 파일 하나를 오프라인에서 검증하기

Node.js 24에서 저장소의 `wallet` 폴더로 이동합니다. 아래는 웹 체험과 같은 임시 체인에서 만든 예시입니다. 원본 CSV는 UTF-8, LF 줄바꿈, 마지막 줄바꿈 포함 33바이트입니다.

```sh
cd wallet
npm ci --ignore-scripts
npm run verify -- verify/sample.json 58f9bb6a9f7abf6ed579dc1198a874600da189dd9685b5291bd83994c82c6569 278eddb535f9f2065a4f010b572e7cef8e3e894bd015dd7add62238408b5a957 examples/posters.csv
```

성공하면 `"fileMatch": true`와 종료 코드 0을 받습니다. 사본에서 수량 120을 170으로 바꾸면 `false`와 종료 코드 1입니다. 잘못된 ID, 파일, 서명 또는 증명도 0이 아닌 코드로 종료됩니다. 명령 형식은 다음과 같습니다.

```text
npm run verify -- 영수증_또는_증명.json 거래_ID 체인_ID [대조할_파일]
```

자신의 자료에는 예시 ID를 쓰지 마세요. 신뢰하는 별도 경로로 ID를 확인하세요. 대조할 파일을 생략하면 서명과 블록 포함을 검사하되 파일 일치 여부를 출력하지 않습니다. 포함 증명만 주면 거래 ID의 포함만 검사합니다. 프로그램에서 JSON 출력을 읽으려면 `npm run` 대신 `node examples/verify.ts`를 실행하세요.

## 직접 영수증 만들기

Rust와 C 링커가 필요합니다. 저장소 루트에서 시작하세요. 이미 위에서 설치한 경우 두 번째 설치는 생략할 수 있습니다.

```sh
cargo build --locked
cd wallet
npm ci --ignore-scripts
npm run demo
```

[예제](file.ts)는 무작위 포트로 임시 노드를 루프백에서 실행합니다. 파일의 SHA-256을 기기에서 계산하고 일회용 주소로 해시에 서명합니다. 접수된 거래가 블록에 포함될 때까지 기다린 뒤 지갑의 검증 코드로 서명과 기록을 대조합니다. 마지막에 노드를 종료하고 임시 체인과 키를 폐기합니다. 공개망에는 쓰지 않습니다.

- 출력한 폴더 `receipts/demo-…`에 영수증, 포함 증명, ID 목록, 검증 안내문과 예시 CSV가 남습니다. 매번 다른 키와 ID를 씁니다.
- `npm run demo -- /path/to/file`로 직접 파일을 고르면 원본을 복사하지 않습니다. 노드에는 파일 이름, 경로와 원문을 보내지 않습니다.
- 직접 빌드한 다른 바이너리를 쓰려면 환경변수 `TOMEI_BIN`에 절대 경로를 지정하세요.
- [내 영수증 검증](https://tomeido.github.io/tomeiChain/verify/#check)에서 `file.receipt.json`을 선택합니다. 거래 ID 칸에 `verify.txt` 전체를 붙여넣고 터미널의 `tx_id`와 `chain_id`를 대조하세요. 검증한 뒤 파일을 선택하세요. 이 예제는 절차 체험용입니다. 실제 기록은 수신자가 신뢰하는 체인과 별도로 관리하는 발신자 키가 필요합니다.

## English

**Verify a file.** With Node.js 24, run the first command block from the repository root. It installs locked dependencies and checks the same 33-byte CSV as the browser demo. After installation, verification works offline. Replace the sample inputs with your receipt, independently trusted transaction ID and chain ID, and the file you received.

```sh
node examples/verify.ts RECEIPT.json TX_ID CHAIN_ID FILE
```

An exact match returns `"fileMatch": true` and exit code 0. A mismatch or failure returns a nonzero exit code. Omit the last argument to check a signed record or a bare inclusion proof without comparing a file. Proofs alone never authenticate a file. Confirm the returned sender address independently.

**Generate a local receipt.** From the repository root, build the Rust node with `cargo build --locked`, enter `wallet`, run `npm ci --ignore-scripts` and then `npm run demo`. Use `npm run demo -- /path/to/file` to try another file. The script starts a disposable loopback node and signs only a file digest. It checks the submitted record against the confirmed transaction and saves the receipt and proof in a new directory under `receipts/`. Paste the contents of `verify.txt` into the transaction ID field in the [browser verifier](https://tomeido.github.io/tomeiChain/verify/en/#check) and check both IDs against your terminal. The temporary chain and signing key are discarded. The script never writes to the public network.

**Use in an app.** [checkReceipt](../verify/check.ts) takes a Blob and two independent IDs. A file can be compared only when the verified record contains a SHA-256 digest.

```ts
import { checkReceipt } from '../verify/check.ts'
import { fileHash } from '../src/record.ts'

export async function compare(receipt: Blob, tx: string, chain: string, file: Blob) {
  const { body, result } = await checkReceipt(receipt, tx, chain)
  if (body?.kind !== 'sha256') throw Error('Expected a file receipt')
  return { matches: body.content === await fileHash(file), sender: body.from, block: result.block }
}
```

For testing only, the sample’s pins come from the same package as its receipt. For real use, get both IDs over a trusted independent channel. Do not use the disposable key or network for persistent records.
