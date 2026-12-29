# tomeiChain

**[Try the demo](https://tomeido.github.io/tomeiChain/verify/en/) · [Check a receipt](https://tomeido.github.io/tomeiChain/verify/en/#check) · [한국어](README.md)**

Did the file change after it was signed? A sender signs the SHA-256 digest of a file and records it on tomeiChain. The recipient can check the file, the sender’s signature and inclusion in a signed block in a browser. The file stays on the recipient’s device. No wallet, account, token or node is needed for verification.

[![Changing a signed order from 120 to 170 copies changes the file hash](wallet/verify/preview-en.png)](https://tomeido.github.io/tomeiChain/verify/en/)

Change one digit in the sample poster order. The name and size stay the same. The receipt still verifies, but the changed file no longer matches. The example uses a real signed receipt from a temporary local chain.

## I received a file

1. Get the file and its `.receipt.json` from the sender. Confirm the transaction ID and chain ID through a separate trusted channel. Compare the sender address independently too.
2. Open [Check my receipt](https://tomeido.github.io/tomeiChain/verify/en/#check). Choose the receipt and enter the transaction ID. The default is the public test network. For another network, open **View or change chain ID** and enter its trusted ID.
3. Select **Verify**, then choose your file. A matching file has the same SHA-256 digest as the signed record. A `.proof.json` only proves transaction ID inclusion. A signed text message has no file to compare.

**Save offline HTML** keeps everything needed for verification in one file. The checker makes no network requests to verify your files. Never enter a wallet backup or a private key.

## I want to sign a file

[tomei Wallet](https://tomeido.github.io/tomeiChain/) is available for Windows, macOS, Debian/Ubuntu and Chrome. The wallet UI is in Korean. Create your wallet and save an encrypted backup before signing. Choose **보내기** (Send). If the recipient has no wallet, select **내 주소 사용** (Use my address). Choose **파일 해시** (File hash). Check the recipient address, sign, and wait for confirmation. Open the transaction and choose **기록과 증명 저장** (Save record and proof).

Send the original and the receipt with a [ready-to-copy note and QR guide](docs/share-files.md#english). Share the two IDs through a separate channel. Only the digest is recorded for a file, but addresses, signatures and times are public too. Avoid sensitive material. Public writes depend on operator policy.

## For developers

- [Run a disposable local node and verify receipts](wallet/examples/README.md#english) with Node.js 24 and Rust. The example never writes to a public chain.
- [Build the standalone verifier](wallet/verify/README.md) with the same checked-in dependencies as the wallet.
- [Explore the public test network](https://domeido.asuscomm.com/tomei/explorer/) or [run a read-only replica](README.md#공개-네트워크에-참여하기). The Rust node includes an HTTP API, an explorer and an embedded sled database.
- [Report a problem](https://github.com/tomeido/tomeiChain/issues/new?template=file-check.md) with your browser version and reproducible steps. Keep personal files, receipts, backups, tokens and keys out of public reports.

The public v1 test network uses one authority to sign blocks. Its chain ID is `aed090c182a18553bff094afab7ba0d61ab7b1c689fdd488b52d680677521980`. Verification cannot establish real-world identity, an exact timestamp, the latest chain state or permanent storage. This software has no coin or token transfer feature.

[MIT license](LICENSE) · [Wallet protocol](wallet/PROTOCOL.md) · [Privacy](wallet/PRIVACY.md)
