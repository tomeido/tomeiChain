#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{
    fs::{self, File},
    io::{self, Read, Write},
    path::{Path, PathBuf},
};
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

const MAX_SIZE: usize = 4 * 1024 * 1024;

fn vault_file(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_local_data_dir()
        .map(|dir| dir.join("wallet.json"))
        .map_err(|_| "지갑 경로를 확인할 수 없습니다.".to_string())
}

fn read_file(path: &Path) -> io::Result<Option<String>> {
    let file = match File::open(path) {
        Ok(value) => value,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(e),
    };
    let mut text = String::new();
    file.take((MAX_SIZE + 1) as u64).read_to_string(&mut text)?;
    if text.is_empty() || text.len() > MAX_SIZE {
        return Err(io::ErrorKind::InvalidData.into());
    }
    Ok(Some(text))
}

fn write_atomic(path: &Path, text: &str) -> io::Result<()> {
    if text.is_empty() || text.len() > MAX_SIZE {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let dir = path.parent().ok_or(io::ErrorKind::InvalidInput)?;
    let mut temp = tempfile::NamedTempFile::new_in(dir)?;
    temp.write_all(text.as_bytes())?;
    temp.as_file().sync_all()?;
    temp.persist(path)?;
    #[cfg(unix)]
    File::open(dir)?.sync_all()?;
    Ok(())
}

// The comparison and replacement must be indivisible across app instances.
// Only an encrypted blob crosses this boundary. The webview never picks a path.
fn replace_file(path: &Path, previous: Option<&str>, text: &str) -> io::Result<bool> {
    let dir = path.parent().ok_or(io::ErrorKind::InvalidInput)?;
    fs::create_dir_all(dir)?;
    let lock = File::options()
        .create(true)
        .truncate(false)
        .write(true)
        .open(dir.join("wallet.lock"))?;
    lock.lock()?;
    if read_file(path)?.as_deref() != previous {
        return Ok(false);
    }
    write_atomic(path, text)?;
    Ok(true)
}

// The save dialog can return other spellings of the same path. Keep exports
// out of the private data directory, including paths via directory symlinks.
fn check_export_path(path: &Path, vault: &Path) -> io::Result<()> {
    if !path
        .extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
    {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    let parent = path.parent().ok_or(io::ErrorKind::InvalidInput)?;
    let private = vault.parent().ok_or(io::ErrorKind::InvalidInput)?;
    match private.canonicalize() {
        Ok(dir) if parent.canonicalize()?.starts_with(&dir) => {
            return Err(io::ErrorKind::PermissionDenied.into())
        }
        Ok(_) => {}
        // Offline verification also works before a wallet is created.
        Err(e) if e.kind() == io::ErrorKind::NotFound => {}
        Err(e) => return Err(e),
    }
    match path.symlink_metadata() {
        Ok(meta) if !meta.is_file() => Err(io::ErrorKind::PermissionDenied.into()),
        Ok(_) => Ok(()),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e),
    }
}

#[tauri::command]
async fn load_wallet(app: tauri::AppHandle) -> Result<Option<String>, String> {
    read_file(&vault_file(&app)?).map_err(|_| "지갑 파일을 읽지 못했습니다.".into())
}

#[tauri::command]
async fn store_wallet(
    app: tauri::AppHandle,
    previous: Option<String>,
    text: String,
) -> Result<bool, String> {
    replace_file(&vault_file(&app)?, previous.as_deref(), &text)
        .map_err(|_| "지갑을 저장하지 못했습니다. 디스크 여유 공간을 확인하세요.".into())
}

#[tauri::command]
async fn save_copy(app: tauri::AppHandle, name: String, text: String) -> Result<bool, String> {
    if !name.ends_with(".json")
        || name.len() > 100
        || !name
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"-.".contains(&c))
    {
        return Err("파일 이름이 올바르지 않습니다.".into());
    }
    let Some(file) = app
        .dialog()
        .file()
        .set_file_name(name)
        .add_filter("JSON", &["json"])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let path = file.into_path().map_err(|_| "다른 경로를 선택하세요.")?;
    check_export_path(&path, &vault_file(&app)?)
        .map_err(|_| "앱 데이터 폴더 밖에 .json 파일로 저장하세요.".to_string())?;
    write_atomic(&path, &text).map_err(|_| "파일을 저장하지 못했습니다.")?;
    Ok(true)
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            load_wallet,
            store_wallet,
            save_copy
        ])
        .run(tauri::generate_context!())
        .expect("tomei Wallet 실행 실패");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stale_or_failed_writes_preserve_the_vault() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("wallet.json");
        assert_eq!(read_file(&path).unwrap(), None);
        assert!(replace_file(&path, None, "first").unwrap());
        assert!(!replace_file(&path, None, "other").unwrap());
        assert!(replace_file(&path, Some("first"), "next").unwrap());
        assert!(!replace_file(&path, Some("first"), "stale").unwrap());
        assert!(replace_file(&path, Some("next"), "").is_err());
        assert_eq!(read_file(&path).unwrap().as_deref(), Some("next"));
    }

    #[test]
    fn exports_cannot_replace_private_data() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        let path = root.join("app").join("wallet.json");
        let export = root.join("backup.json");
        check_export_path(&export, &path).unwrap();
        assert!(replace_file(&path, None, "encrypted").unwrap());
        check_export_path(&export, &path).unwrap();
        assert!(check_export_path(&path, &path).is_err());
        assert!(check_export_path(&root.join("app/./copy.json"), &path).is_err());
        assert!(check_export_path(&root.join("backup.txt"), &path).is_err());
        #[cfg(unix)]
        {
            use std::os::unix::fs::symlink;
            symlink(root.join("app"), root.join("alias")).unwrap();
            symlink(&path, &export).unwrap();
            assert!(check_export_path(&root.join("alias/wallet.json"), &path).is_err());
            assert!(check_export_path(&export, &path).is_err());
        }
        assert_eq!(read_file(&path).unwrap().as_deref(), Some("encrypted"));
    }
}
