use super::tests::{signed_block, OP_ADD};
use super::*;
use crate::Transaction;
use ed25519_dalek::SigningKey;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::watch;

fn pending_anchor(chain: &Chain) -> Transaction {
    assert_eq!(chain.store.mantis_outbox.len(), 1);
    let (key, bytes) = chain.store.mantis_outbox.first().unwrap().unwrap();
    let tx: Transaction = bincode::deserialize(&bytes).unwrap();
    assert_eq!(key.as_ref(), tx.id.as_bytes());
    assert!(tx.verify_id());
    tx
}

async fn produce_anchor(chain: &Arc<Chain>, id: &str) {
    let (shutdown_tx, shutdown_rx) = watch::channel(false);
    let producer = tokio::spawn(crate::block_producer(
        chain.clone(),
        Duration::from_millis(10),
        shutdown_rx,
    ));
    let height = chain.wait_for_commit(id, Duration::from_secs(5)).await;
    shutdown_tx.send(true).unwrap();
    tokio::time::timeout(Duration::from_secs(5), producer)
        .await
        .expect("block producer should stop")
        .unwrap();
    assert_eq!(height, Some(1), "periodic producer must recover the anchor");
    assert!(chain.store.mantis_outbox.is_empty());
    assert!(chain.mempool.lock().await.queue.is_empty());
    assert_eq!(chain.snapshot().await.0.total_txs, 1);
}

#[tokio::test]
async fn full_mempool_outbox_recovers_through_producer_without_reposting() {
    let (chain, dir) = crate::tests::test_chain();
    chain.mempool.lock().await.bytes = crate::MAX_MEMPOOL_BYTES;
    let raw = signed_block(
        &SigningKey::from_bytes(&[31u8; 32]),
        1,
        GENESIS_HASH,
        &[OP_ADD],
    )
    .replacen('{', "{\n  ", 1);
    let block: MantisBlock = serde_json::from_str(&raw).unwrap();
    let request = format!("[{raw}]");
    let (status, response) = post_blocks(&chain, request.as_bytes()).await;
    assert_eq!(status, 200);
    assert_eq!(
        serde_json::from_str::<serde_json::Value>(&response).unwrap(),
        serde_json::json!({"len": 2, "appended": 1})
    );
    let anchor = pending_anchor(&chain);
    assert_eq!(
        chain.store.mantis_get_raw(1).unwrap().unwrap().as_ref(),
        raw.as_bytes()
    );
    assert_eq!(
        chain.store.mantis_head_meta().unwrap(),
        Some((2, block.hash))
    );
    retry_anchors(&chain).await.unwrap();
    assert_eq!(pending_anchor(&chain), anchor);
    assert!(chain.mempool.lock().await.queue.is_empty());

    chain.mempool.lock().await.bytes = 0;
    produce_anchor(&chain, &anchor.id).await;
    let sealed = chain.store.get_block(1).unwrap().unwrap();
    sealed.verify_integrity().unwrap();
    assert_eq!(sealed.transactions, vec![anchor]);
    assert_eq!(get_blocks(&chain, Some("from=1")).await, (200, request));

    drop(chain);
    std::fs::remove_dir_all(dir).unwrap();
}

#[tokio::test]
async fn queued_anchor_restarts_with_exact_id_and_concurrent_retries_commit_once() {
    let (chain, dir) = crate::tests::test_chain();
    let config = crate::tests::test_config(dir.clone());
    let raw = signed_block(
        &SigningKey::from_bytes(&[32u8; 32]),
        1,
        GENESIS_HASH,
        &[OP_ADD],
    );
    let request = format!("[{raw}]");
    assert_eq!(post_blocks(&chain, request.as_bytes()).await.0, 200);
    let anchor = pending_anchor(&chain);
    assert_eq!(chain.mempool.lock().await.queue.front(), Some(&anchor));
    assert_eq!(chain.store.tx_height(&anchor.id).unwrap(), None);
    chain.store.flush().await.unwrap();
    drop(chain);

    // A queued anchor is still durable when the in-memory queue disappears.
    let (chain, resumed) = Chain::bootstrap(&config).unwrap();
    assert!(resumed);
    assert!(chain.mempool.lock().await.queue.is_empty());
    assert_eq!(pending_anchor(&chain), anchor);
    tokio::time::sleep(Duration::from_millis(2)).await;
    let (retry_a, retry_b, replay) = tokio::join!(
        retry_anchors(&chain),
        retry_anchors(&chain),
        post_blocks(&chain, request.as_bytes())
    );
    retry_a.unwrap();
    retry_b.unwrap();
    assert_eq!(replay.0, 200);
    assert_eq!(
        serde_json::from_str::<serde_json::Value>(&replay.1).unwrap(),
        serde_json::json!({"len": 2, "appended": 0})
    );
    {
        let pool = chain.mempool.lock().await;
        assert_eq!(pool.queue.len(), 1);
        assert_eq!(pool.queue.front(), Some(&anchor));
    }
    assert_eq!(pending_anchor(&chain), anchor);
    let sealed = chain.seal_pending_block().await.unwrap().unwrap();
    sealed.verify_integrity().unwrap();
    assert_eq!(sealed.transactions, vec![anchor.clone()]);
    assert!(chain.store.mantis_outbox.is_empty());
    drop(chain);

    // Core commit removes its outbox entry atomically, including across reopen.
    let (chain, resumed) = Chain::bootstrap(&config).unwrap();
    assert!(resumed);
    assert!(chain.store.mantis_outbox.is_empty());
    retry_anchors(&chain).await.unwrap();
    assert_eq!(post_blocks(&chain, request.as_bytes()).await.0, 200);
    assert!(chain.seal_pending_block().await.unwrap().is_none());
    assert_eq!(chain.store.tx_height(&anchor.id).unwrap(), Some(1));
    assert_eq!(chain.snapshot().await.0.total_txs, 1);
    assert_eq!(get_blocks(&chain, Some("from=1")).await, (200, request));

    drop(chain);
    std::fs::remove_dir_all(dir).unwrap();
}

#[tokio::test]
async fn unqueued_anchor_survives_restart_and_producer_recovers_without_reposting() {
    let (chain, dir) = crate::tests::test_chain();
    let config = crate::tests::test_config(dir.clone());
    chain.mempool.lock().await.bytes = crate::MAX_MEMPOOL_BYTES;
    let raw = signed_block(
        &SigningKey::from_bytes(&[33u8; 32]),
        1,
        GENESIS_HASH,
        &[OP_ADD],
    );
    let request = format!("[{raw}]");
    assert_eq!(post_blocks(&chain, request.as_bytes()).await.0, 200);
    let anchor = pending_anchor(&chain);
    assert!(chain.mempool.lock().await.queue.is_empty());
    chain.store.flush().await.unwrap();
    drop(chain);

    let (chain, resumed) = Chain::bootstrap(&config).unwrap();
    assert!(resumed);
    assert_eq!(pending_anchor(&chain), anchor);
    produce_anchor(&chain, &anchor.id).await;
    assert_eq!(
        chain.store.get_block(1).unwrap().unwrap().transactions,
        vec![anchor]
    );
    assert_eq!(get_blocks(&chain, Some("from=1")).await, (200, request));

    drop(chain);
    std::fs::remove_dir_all(dir).unwrap();
}

#[tokio::test]
async fn rejected_batch_keeps_original_history_head_and_outbox_unchanged() {
    let (chain, dir) = crate::tests::test_chain();
    let key = SigningKey::from_bytes(&[34u8; 32]);
    let first = signed_block(&key, 1, GENESIS_HASH, &[OP_ADD]);
    let first_block: MantisBlock = serde_json::from_str(&first).unwrap();
    let mut second: MantisBlock =
        serde_json::from_str(&signed_block(&key, 2, &first_block.hash, &[OP_ADD])).unwrap();
    second.sig = "00".repeat(64);
    let request = format!("[{first},{}]", serde_json::to_string(&second).unwrap());

    assert_eq!(post_blocks(&chain, request.as_bytes()).await.0, 409);
    assert!(chain.store.mantis_get_raw(1).unwrap().is_none());
    assert!(chain.store.mantis_get_raw(2).unwrap().is_none());
    assert_eq!(
        chain.store.mantis_head_meta().unwrap(),
        Some((1, GENESIS_HASH.to_string()))
    );
    assert_eq!(
        *chain.mantis_head.lock().await,
        (1, GENESIS_HASH.to_string())
    );
    assert!(chain.store.mantis_outbox.is_empty());
    assert!(chain.mempool.lock().await.queue.is_empty());

    drop(chain);
    std::fs::remove_dir_all(dir).unwrap();
}

#[tokio::test]
async fn bounded_retry_skips_persistently_invalid_entry_and_reaches_later_anchor() {
    let (chain, dir) = crate::tests::test_chain();
    let mut good = anchor_transaction(1, GENESIS_HASH, "tester");
    good.timestamp = 0;
    good.id = crate::compute_tx_id(&good.namespace, &good.payload, good.timestamp, &good.tags);
    // Keep the fixture small: an empty namespace fails submission just as a
    // permanently oversized anchor does. Both IDs must still verify correctly.
    let bad = (0..1024)
        .map(|timestamp| Transaction {
            id: crate::compute_tx_id("", "invalid anchor", timestamp, &[]),
            namespace: String::new(),
            payload: "invalid anchor".to_string(),
            timestamp,
            tags: Vec::new(),
            signature: None,
        })
        .find(|tx| tx.id < good.id)
        .expect("fixed invalid fixture must sort before the valid anchor");
    assert!(bad.verify_id());
    assert!(good.verify_id());
    for tx in [&bad, &good] {
        chain
            .store
            .mantis_outbox
            .insert(tx.id.as_bytes(), bincode::serialize(tx).unwrap())
            .unwrap();
    }

    retry_anchors_bounded(&chain, 1).await.unwrap();
    assert!(chain.mempool.lock().await.queue.is_empty());
    assert_eq!(chain.store.mantis_outbox.len(), 2);

    retry_anchors_bounded(&chain, 1).await.unwrap();
    {
        let pool = chain.mempool.lock().await;
        assert_eq!(pool.queue.len(), 1);
        assert_eq!(pool.queue.front(), Some(&good));
    }
    let sealed = chain.seal_pending_block().await.unwrap().unwrap();
    sealed.verify_integrity().unwrap();
    assert_eq!(sealed.transactions, vec![good.clone()]);
    assert_eq!(chain.store.tx_height(&good.id).unwrap(), Some(1));
    assert_eq!(chain.store.tx_height(&bad.id).unwrap(), None);
    assert_eq!(pending_anchor(&chain), bad);

    drop(chain);
    std::fs::remove_dir_all(dir).unwrap();
}
