use super::{err, write_file};
use serde::{Deserialize, Serialize};
use std::{
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Manager};

#[derive(Serialize, Deserialize, Clone)]
pub struct Entry {
    path: PathBuf,
    time: u64,
    pinned: bool,
}
#[derive(Default)]
pub struct History {
    pending: Mutex<Option<PathBuf>>,
    access: Mutex<()>,
}
fn file(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_local_data_dir().map_err(err)?;
    std::fs::create_dir_all(&dir).map_err(err)?;
    Ok(dir.join("recent-worlds.json"))
}
fn load(path: &Path) -> Result<Vec<Entry>, String> {
    if !path.exists() {
        return Ok(vec![]);
    }
    serde_json::from_slice(&std::fs::read(path).map_err(err)?).map_err(err)
}
fn push(entries: &mut Vec<Entry>, path: PathBuf, time: u64) {
    let pinned = entries.iter().any(|e| e.path == path && e.pinned);
    entries.retain(|e| e.path != path);
    entries.insert(0, Entry { path, time, pinned });
    entries.sort_by_key(|e| !e.pinned);
    entries.truncate(16)
}
fn update(app: &AppHandle, f: impl FnOnce(&mut Vec<Entry>)) -> Result<Vec<Entry>, String> {
    let state = app.state::<History>();
    let _lock = state.access.lock().map_err(err)?;
    let file = file(app)?;
    let mut items = load(&file)?;
    f(&mut items);
    write_file(&file, "json", &serde_json::to_vec(&items).map_err(err)?)?;
    Ok(items)
}
pub fn remember(app: &AppHandle, path: PathBuf) -> Result<(), String> {
    let time = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(err)?
        .as_secs();
    update(app, |list| push(list, path, time)).map(|_| ())
}
pub fn stage(app: &AppHandle, path: PathBuf) {
    *app.state::<History>().pending.lock().unwrap() = Some(path)
}
#[tauri::command]
pub fn accept_world(app: AppHandle) -> Result<(), String> {
    let path = app
        .state::<History>()
        .pending
        .lock()
        .map_err(err)?
        .take()
        .ok_or("无待确认工程")?;
    remember(&app, path)
}
#[tauri::command]
pub fn recent_worlds(app: AppHandle) -> Result<Vec<Entry>, String> {
    load(&file(&app)?)
}
#[tauri::command]
pub fn edit_recent(app: AppHandle, path: PathBuf, remove: bool) -> Result<Vec<Entry>, String> {
    update(&app, |items| {
        if remove {
            items.retain(|e| e.path != path)
        } else if let Some(e) = items.iter_mut().find(|e| e.path == path) {
            e.pinned = !e.pinned;
            items.sort_by_key(|e| (!e.pinned, std::cmp::Reverse(e.time)))
        }
    })
}
pub fn resolve(app: &AppHandle, path: PathBuf) -> Result<PathBuf, String> {
    load(&file(app)?)?
        .into_iter()
        .find(|e| {
            e.path == path
                && path
                    .extension()
                    .is_some_and(|x| x.eq_ignore_ascii_case("aethermap"))
        })
        .map(|e| e.path)
        .ok_or("记录已失效，请重新选择文件".into())
}
#[test]
fn pinned_and_deduplicated() {
    let mut v = vec![];
    push(&mut v, "one".into(), 0);
    v[0].pinned = true;
    for i in 1..21 {
        push(&mut v, i.to_string().into(), i)
    }
    push(&mut v, "20".into(), 23);
    assert_eq!(v.len(), 16);
    assert!(v[0].pinned);
    assert_eq!(v[1].time, 23);
}
