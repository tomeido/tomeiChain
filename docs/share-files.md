# 지갑이 없는 사람에게 파일 보내기

[English](#english) · [주문서로 체험](https://tomeido.github.io/tomeiChain/verify/) · [받은 파일 검증](https://tomeido.github.io/tomeiChain/verify/#check) · [안내 이미지](guide-ko.png)

포스터를 120부 주문했다면 인쇄소도 같은 주문서를 받았는지 확인할 수 있습니다. 인쇄소에 지갑이 없어도 됩니다. 보낸 사람이 최종 파일의 해시에 서명하고, 받는 사람은 파일과 영수증을 브라우저에서 대조합니다.

## 보내는 사람

1. **최종본을 먼저 저장하세요.** [tomei Wallet](https://tomeido.github.io/tomeiChain/)에서 **보내기**를 엽니다. 상대방에게 지갑이 없으면 **내 주소 사용**을 누르세요. 이 경우 체인의 발신 주소와 수신 주소가 모두 내 주소입니다. 상대방의 신원이나 수령 여부는 기록하지 않습니다.
2. **파일 해시**를 고르고 최종본을 선택합니다. **전송 내용 검토**에서 주소, 해시와 네트워크를 확인한 뒤 **서명하고 보내기**를 누르세요. 공개 기록에는 주소, 해시, 서명, 시각이 남습니다. 민감한 파일은 사용하지 마세요. 노드에 따라 쓰기 권한이 필요합니다.
3. **발신자 서명과 블록 포함 검증 완료**가 표시되면 **기록과 증명 저장**을 누릅니다. 최종본과 `.receipt.json` 두 파일을 전달하세요. `.proof.json`만으로는 파일을 대조할 수 없습니다.
4. 거래 상세에서 **거래 ID**와 **체인 ID**를 복사하세요. 아래 대괄호 부분을 각각 64자리 값으로 바꾼 뒤 평소 상대방과 쓰던 **별도 경로**로 세 줄을 전달합니다. 내 지갑 주소도 따로 확인할 수 있도록 알려 주세요.

```text
https://tomeido.github.io/tomeiChain/verify/#check
Transaction ID [거래 ID]
Chain ID [체인 ID]
```

정식판 1.0.0에서는 두 ID를 개별 복사합니다. [웹 검증기](https://tomeido.github.io/tomeiChain/verify/#check)에서 영수증을 검증한 뒤 **검증한 기록 보기 → 검증 주소와 두 ID 복사**를 누르면 위 세 줄이 한 번에 복사됩니다. 받는 사람은 세 줄을 거래 ID 칸에 붙여넣을 수 있습니다.

## 파일과 함께 보낼 안내문

```text
첨부한 파일과 .receipt.json 영수증을 함께 저장해 주세요.
https://tomeido.github.io/tomeiChain/verify/#check 에서 영수증을 선택하고,
제가 따로 보낸 세 줄을 거래 ID 칸에 붙여넣어 주세요.
두 ID를 확인하고 ‘검증하기’를 누른 뒤 받은 파일을 선택해 주세요.
‘파일이 일치합니다’가 뜨면 ‘검증한 기록 보기’에서 보낸 주소도 확인해 주세요.
```

파일이 다르면 다시 저장하거나 변환하기 전의 파일을 확인하세요. 사진 압축, 문서 재저장, CSV 줄바꿈 변환으로도 결과가 달라집니다. 일치는 서명한 해시와의 일치를 뜻합니다. 실제 신원이나 파일의 안전성을 보장하지 않습니다.

[![휴대폰으로 검증 페이지를 여는 QR과 세 단계 안내](guide-ko.png)](https://tomeido.github.io/tomeiChain/verify/#check)

QR에는 공개 검증 페이지 주소만 들어 있습니다. 파일이나 ID를 넣지 않습니다. 지갑 백업, 비밀번호, 쓰기 토큰과 개인키는 보내지 마세요.

## English

[Try the poster order](https://tomeido.github.io/tomeiChain/verify/en/) · [Check a receipt](https://tomeido.github.io/tomeiChain/verify/en/#check) · [Download the guide](guide-en.png)

The recipient needs only a browser. If they have no wallet address, the sender can sign a file digest using their own address as the destination. This makes no claim about who received the file.

1. Save the final file. In [tomei Wallet](https://tomeido.github.io/tomeiChain/), select **보내기** (Send), **내 주소 사용** (Use my address), then **파일 해시** (File hash).
2. Select the file. Choose **전송 내용 검토** (Review), confirm the address, digest and network, then **서명하고 보내기** (Sign and send). The addresses, digest, signature and times become public. Avoid sensitive material. The node may require write permission.
3. Wait for confirmation of the signature and block inclusion. Choose **기록과 증명 저장** (Save record and proof). Send the exact file and the `.receipt.json` together. A `.proof.json` alone cannot verify a file.
4. In the transaction details, copy the transaction ID and chain ID separately. Replace the bracketed fields below with the two 64-digit hex values. Send these three lines through a separate trusted channel. Let the recipient confirm your wallet address independently too.

```text
https://tomeido.github.io/tomeiChain/verify/en/#check
Transaction ID [transaction ID]
Chain ID [chain ID]
```

Alternatively, verify the receipt on the [English page](https://tomeido.github.io/tomeiChain/verify/en/#check). Open **Inspect verified record** and select **Copy verification link and both IDs**.

### Include this note with the file

```text
Save the file and its .receipt.json together.
Open https://tomeido.github.io/tomeiChain/verify/en/#check and select the receipt.
Paste the three lines I sent separately into the transaction ID field.
Check both IDs, select Verify, then choose the file.
If the file matches, open Inspect verified record and check my sender address too.
```

If the file differs, ask for the original bytes. Re-saving a document, compressing an image or changing CSV line endings can change the result. A match confirms the signed digest. It cannot establish real-world identity or whether the file is safe to open.

[![Scan to open the checker or follow the three steps on this card](guide-en.png)](https://tomeido.github.io/tomeiChain/verify/en/#check)

The QR code contains only the public page URL. Keep wallet backups, passwords, write tokens and private keys to yourself.
