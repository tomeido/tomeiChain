use super::tests::{signed_block, OP_ADD};
use super::*;
use ed25519_dalek::SigningKey;

#[tokio::test]
async fn anchor_submission_reports_pool_full_without_claiming_mempool_state() {
    let (chain, dir) = crate::tests::test_chain();
    chain.mempool.lock().await.bytes = crate::MAX_MEMPOOL_BYTES;

    let result = submit_anchor(&chain, 1, GENESIS_HASH, "tester").await;
    assert!(matches!(result, Err(AnchorSubmitError::PoolFull)));
    {
        let mut pool = chain.mempool.lock().await;
        assert!(pool.queue.is_empty());
        assert!(pool.ids.is_empty());
        assert!(pool.pending_tags.is_empty());
        assert!(pool.sealing.is_empty());
        assert_eq!(pool.bytes, crate::MAX_MEMPOOL_BYTES);
        pool.bytes = 0;
    }

    // A caller can explicitly retry after capacity returns. Automatic recovery
    // and durable retry state are separate work from reporting this failure.
    assert!(submit_anchor(&chain, 1, GENESIS_HASH, "tester")
        .await
        .is_ok());
    assert_eq!(chain.mempool.lock().await.queue.len(), 1);

    drop(chain);
    std::fs::remove_dir_all(dir).unwrap();
}

#[tokio::test]
async fn full_mempool_preserves_mantis_merge_response_raw_bytes_and_head() {
    let (chain, dir) = crate::tests::test_chain();
    chain.mempool.lock().await.bytes = crate::MAX_MEMPOOL_BYTES;
    let raw = signed_block(
        &SigningKey::from_bytes(&[21u8; 32]),
        1,
        GENESIS_HASH,
        &[OP_ADD],
    )
    .replacen('{', "{\n  ", 1);
    let block: MantisBlock = serde_json::from_str(&raw).unwrap();
    let request = format!("[{raw}]");

    let (code, body) = post_blocks(&chain, request.as_bytes()).await;
    assert_eq!(code, 200);
    assert_eq!(
        serde_json::from_str::<serde_json::Value>(&body).unwrap(),
        serde_json::json!({"len": 2, "appended": 1})
    );
    assert_eq!(
        chain.store.mantis_get_raw(1).unwrap().unwrap().as_ref(),
        raw.as_bytes()
    );
    assert_eq!(
        chain.store.mantis_head_meta().unwrap(),
        Some((2, block.hash.clone()))
    );
    assert_eq!(*chain.mantis_head.lock().await, (2, block.hash));
    assert_eq!(
        get_blocks(&chain, Some("from=1")).await,
        (200, request.clone())
    );

    // While the pool is still saturated, re-pushing the stored block remains
    // an idempotent merge. This does not claim recovery of its missing anchor.
    let (code, body) = post_blocks(&chain, request.as_bytes()).await;
    assert_eq!(code, 200);
    assert_eq!(
        serde_json::from_str::<serde_json::Value>(&body).unwrap(),
        serde_json::json!({"len": 2, "appended": 0})
    );
    {
        let pool = chain.mempool.lock().await;
        assert!(pool.queue.is_empty());
        assert!(pool.ids.is_empty());
        assert!(pool.pending_tags.is_empty());
    }

    drop(chain);
    std::fs::remove_dir_all(dir).unwrap();
}

#[tokio::test]
async fn successful_mantis_merge_seals_one_compatible_anchor_and_retry_is_idempotent() {
    let (chain, dir) = crate::tests::test_chain();
    let raw = signed_block(
        &SigningKey::from_bytes(&[22u8; 32]),
        1,
        GENESIS_HASH,
        &[OP_ADD],
    );
    let block: MantisBlock = serde_json::from_str(&raw).unwrap();
    let request = format!("[{raw}]");
    assert_eq!(post_blocks(&chain, request.as_bytes()).await.0, 200);

    let sealed = chain.seal_pending_block().await.unwrap().unwrap();
    sealed.verify_integrity().unwrap();
    assert_eq!(sealed.transactions.len(), 1);
    let anchor = &sealed.transactions[0];
    assert_eq!(anchor.namespace, "mantis-cad");
    assert_eq!(
        anchor.payload,
        serde_json::json!({
            "type": "mantis_block_anchor",
            "index": 1,
            "hash": block.hash,
            "author": "tester",
        })
        .to_string()
    );
    assert_eq!(anchor.signature, None);
    assert!(anchor.tags.is_empty());
    assert_eq!(chain.store.tx_height(&anchor.id).unwrap(), Some(1));

    // Move beyond the original timestamp so submit_tx's same-millisecond ID
    // deduplication cannot hide an accidental second anchor submission.
    tokio::time::sleep(std::time::Duration::from_millis(2)).await;
    let (code, body) = post_blocks(&chain, request.as_bytes()).await;
    assert_eq!(code, 200);
    assert_eq!(
        serde_json::from_str::<serde_json::Value>(&body).unwrap(),
        serde_json::json!({"len": 2, "appended": 0})
    );
    assert!(chain.mempool.lock().await.queue.is_empty());
    assert!(chain.seal_pending_block().await.unwrap().is_none());

    drop(chain);
    std::fs::remove_dir_all(dir).unwrap();
}
