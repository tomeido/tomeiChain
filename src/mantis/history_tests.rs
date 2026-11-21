use super::tests::{signed_block, OP_ADD};
use super::*;
use ed25519_dalek::{Signer, SigningKey};

fn temporary_store() -> Store {
    let db = sled::Config::new().temporary(true).open().unwrap();
    Store {
        blocks: db.open_tree("blocks").unwrap(),
        state: db.open_tree("state").unwrap(),
        signatures: db.open_tree("network_signatures").unwrap(),
        mantis_blocks: db.open_tree("mantis_blocks").unwrap(),
        mantis_outbox: db.open_tree("mantis_outbox").unwrap(),
        explorer: crate::explorer::Index::open(&db).unwrap(),
        db,
    }
}

fn populated_history(store: &Store) -> (u64, String) {
    assert_eq!(init(store).unwrap(), (1, GENESIS_HASH.to_string()));
    let key = SigningKey::from_bytes(&[41; 32]);
    let mut head = GENESIS_HASH.to_string();
    for index in 1..=2 {
        // Outer JSON whitespace is valid and must survive restart byte-for-byte.
        let raw = signed_block(&key, index, &head, &[OP_ADD]).replacen('{', "{\n  ", 1);
        head = serde_json::from_str::<MantisBlock>(&raw).unwrap().hash;
        store
            .mantis_commit(&[(index, raw)], index + 1, &head)
            .unwrap();
    }
    (3, head)
}

fn tree_bytes(tree: &sled::Tree) -> Vec<(Vec<u8>, Vec<u8>)> {
    tree.iter()
        .map(|entry| {
            let (key, value) = entry.unwrap();
            (key.to_vec(), value.to_vec())
        })
        .collect()
}

fn assert_integrity_without_changes(store: &Store, case: &str) {
    let blocks = tree_bytes(&store.mantis_blocks);
    let state = tree_bytes(&store.state);
    let outbox = tree_bytes(&store.mantis_outbox);
    let result = init(store);
    assert!(
        matches!(result, Err(ChainError::Integrity(_))),
        "{case}: expected Integrity, got {result:?}"
    );
    assert_eq!(tree_bytes(&store.mantis_blocks), blocks, "{case}: blocks");
    assert_eq!(tree_bytes(&store.state), state, "{case}: state");
    assert_eq!(tree_bytes(&store.mantis_outbox), outbox, "{case}: outbox");
}

fn resign(block: &mut MantisBlock) {
    block.hash = block.compute_hash();
    let key = SigningKey::from_bytes(&[41; 32]);
    block.sig = hex_encode(&key.sign(&hex_decode(&block.hash).unwrap()).to_bytes());
}

#[test]
fn empty_and_reopened_histories_preserve_genesis_and_original_bytes() {
    let dir = crate::tests::temp_dir("mantis-history-reopen");
    let store = Store::open(&dir).unwrap();
    let genesis = (1, GENESIS_HASH.to_string());
    assert_eq!(init(&store).unwrap(), genesis);
    let genesis_bytes = serde_json::to_vec(&genesis_block()).unwrap();
    assert_eq!(
        store.mantis_get_raw(0).unwrap().unwrap().as_ref(),
        genesis_bytes
    );
    store.db.flush().unwrap();
    drop(store);

    let store = Store::open(&dir).unwrap();
    assert_eq!(init(&store).unwrap(), genesis);
    let expected_head = populated_history(&store);
    let expected_blocks = tree_bytes(&store.mantis_blocks);
    let expected_state = tree_bytes(&store.state);
    store.db.flush().unwrap();
    drop(store);

    let store = Store::open(&dir).unwrap();
    assert_eq!(init(&store).unwrap(), expected_head);
    assert_eq!(tree_bytes(&store.mantis_blocks), expected_blocks);
    assert_eq!(tree_bytes(&store.state), expected_state);
    drop(store);
    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
fn stored_history_rejects_gaps_and_malformed_or_noncontiguous_keys() {
    for case in [
        "missing genesis",
        "missing middle",
        "missing tip",
        "short key",
        "long key",
        "noncontiguous key",
        "extra block",
    ] {
        let store = temporary_store();
        populated_history(&store);
        match case {
            "missing genesis" => {
                store.mantis_blocks.remove(0u64.to_be_bytes()).unwrap();
            }
            "missing middle" => {
                store.mantis_blocks.remove(1u64.to_be_bytes()).unwrap();
            }
            "missing tip" => {
                store.mantis_blocks.remove(2u64.to_be_bytes()).unwrap();
            }
            "extra block" => {
                let tip: MantisBlock =
                    serde_json::from_slice(&store.mantis_get_raw(2).unwrap().unwrap()).unwrap();
                let raw = signed_block(&SigningKey::from_bytes(&[41; 32]), 3, &tip.hash, &[OP_ADD]);
                store
                    .mantis_blocks
                    .insert(3u64.to_be_bytes(), raw.as_bytes())
                    .unwrap();
            }
            _ => {
                let raw = store
                    .mantis_blocks
                    .remove(1u64.to_be_bytes())
                    .unwrap()
                    .unwrap();
                let key = match case {
                    "short key" => vec![0; 7],
                    "long key" => vec![0; 9],
                    "noncontiguous key" => 7u64.to_be_bytes().to_vec(),
                    _ => unreachable!(),
                };
                store.mantis_blocks.insert(key, raw).unwrap();
            }
        }
        assert_integrity_without_changes(&store, case);
    }
}

#[test]
fn stored_history_validates_block_index_links_hashes_signatures_and_ops() {
    for case in [
        "index",
        "previous hash",
        "hash",
        "signature",
        "middle signature",
        "author key",
        "invalid op",
        "noncanonical op",
        "malformed json",
        "invalid utf8",
    ] {
        let store = temporary_store();
        populated_history(&store);
        let index = if case == "middle signature" { 1 } else { 2 };
        let mut block: MantisBlock =
            serde_json::from_slice(&store.mantis_get_raw(index).unwrap().unwrap()).unwrap();
        match case {
            "index" => {
                block.index = 99;
                resign(&mut block);
            }
            "previous hash" => {
                block.prev_hash = GENESIS_HASH.to_string();
                resign(&mut block);
            }
            "hash" => {
                block.hash = "00".repeat(32);
                block.sig = hex_encode(
                    &SigningKey::from_bytes(&[41; 32])
                        .sign(&hex_decode(&block.hash).unwrap())
                        .to_bytes(),
                );
            }
            "signature" | "middle signature" => block.sig = "00".repeat(64),
            "author key" => {
                block.author_pk = "00".repeat(32);
                resign(&mut block);
            }
            "invalid op" | "noncanonical op" => {
                let op = if case == "invalid op" {
                    r#"{"op":"Unknown"}"#.to_string()
                } else {
                    OP_ADD.replacen('{', "{ ", 1)
                };
                block.ops = vec![RawValue::from_string(op).unwrap()];
                resign(&mut block);
            }
            "malformed json" | "invalid utf8" => {}
            _ => unreachable!(),
        }
        // Keep metadata consistent with the corrupted tip to isolate block checks.
        let head = if index == 2 {
            block.hash.clone()
        } else {
            store.mantis_head_meta().unwrap().unwrap().1
        };
        store
            .mantis_commit(&[(index, serde_json::to_string(&block).unwrap())], 3, &head)
            .unwrap();
        if case == "malformed json" {
            store
                .mantis_blocks
                .insert(2u64.to_be_bytes(), b"{".as_slice())
                .unwrap();
        } else if case == "invalid utf8" {
            store
                .mantis_blocks
                .insert(2u64.to_be_bytes(), &[0xff])
                .unwrap();
        }
        assert_integrity_without_changes(&store, case);
    }
}

#[test]
fn stored_history_requires_the_canonical_unsigned_genesis() {
    for case in [
        "content",
        "self-consistent replacement",
        "hash",
        "signature",
    ] {
        let store = temporary_store();
        init(&store).unwrap();
        let mut genesis = genesis_block();
        match case {
            "content" => genesis.message.push_str(" altered"),
            "self-consistent replacement" => {
                genesis.timestamp_ms = 1;
                genesis.hash = genesis.compute_hash();
            }
            "hash" => genesis.hash = "00".repeat(32),
            "signature" => genesis.sig = "00".repeat(64),
            _ => unreachable!(),
        }
        store
            .mantis_commit(
                &[(0, serde_json::to_string(&genesis).unwrap())],
                1,
                &genesis.hash,
            )
            .unwrap();
        assert_integrity_without_changes(&store, case);
    }
}

#[test]
fn stored_history_rejects_missing_malformed_or_inconsistent_head_metadata() {
    for case in [
        "missing",
        "malformed",
        "missing head",
        "trailing bytes",
        "zero length",
        "short length",
        "long length",
        "wrong head",
    ] {
        let store = temporary_store();
        let (len, head) = populated_history(&store);
        match case {
            "missing" => {
                store.state.remove(b"mantis_head").unwrap();
            }
            "malformed" => {
                store.state.insert(b"mantis_head", &[0xff]).unwrap();
            }
            "missing head" => {
                store
                    .state
                    .insert(b"mantis_head", bincode::serialize(&len).unwrap())
                    .unwrap();
            }
            "trailing bytes" => {
                let mut bytes = bincode::serialize(&(len, head)).unwrap();
                bytes.extend_from_slice(b"garbage");
                store.state.insert(b"mantis_head", bytes).unwrap();
            }
            _ => {
                let meta = match case {
                    "zero length" => (0, head),
                    "short length" => (
                        len - 1,
                        serde_json::from_slice::<MantisBlock>(
                            &store.mantis_get_raw(1).unwrap().unwrap(),
                        )
                        .unwrap()
                        .hash,
                    ),
                    "long length" => (len + 1, head),
                    "wrong head" => (len, GENESIS_HASH.to_string()),
                    _ => unreachable!(),
                };
                store
                    .state
                    .insert(b"mantis_head", bincode::serialize(&meta).unwrap())
                    .unwrap();
            }
        }
        assert_integrity_without_changes(&store, case);
    }
}
