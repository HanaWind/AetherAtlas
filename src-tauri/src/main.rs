#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod recent;
mod terrain;
use serde::{Deserialize, Serialize};
use std::{fs, io::Write, sync::Mutex};
use tauri::{ipc::Response, State};
use terrain::{Stroke, N};

#[derive(Clone, Serialize, Deserialize)]
struct Map {
    schema_version: String,
    height: Vec<u8>,
    strokes: Vec<Stroke>,
}
impl Default for Map {
    fn default() -> Self {
        Self {
            schema_version: "0.1".into(),
            height: vec![35; N * N],
            strokes: vec![],
        }
    }
}
#[derive(Default)]
struct Studio {
    map: Map,
    past: Vec<Map>,
    future: Vec<Map>,
    preview: Option<Map>,
}
impl Studio {
    fn apply(&mut self, next: Map) {
        self.past.push(std::mem::replace(&mut self.map, next));
        if self.past.len() > 10 {
            self.past.remove(0);
        }
        self.future.clear();
    }
}
type Desk<'a> = State<'a, Mutex<Studio>>;
#[tauri::command]
async fn reference(seed: u32, count: i32, size: f32) -> Response {
    Response::new(terrain::islands(seed, count, size.clamp(0.6, 1.3)))
}
#[tauri::command]
async fn preview(state: Desk<'_>, strokes: Vec<Stroke>) -> Result<Response, String> {
    if strokes.len() > 32 {
        return Err("请先采用当前草稿".into());
    }
    let mut desk = state.lock().unwrap();
    let mut next = desk.map.clone();
    for stroke in strokes {
        next.height = terrain::edit(next.height, &stroke)?;
        next.strokes.push(stroke);
    }
    let data = next.height.clone();
    desk.preview = Some(next);
    Ok(Response::new(data))
}
#[tauri::command]
fn change(state: Desk<'_>, action: String) -> Result<Response, String> {
    let mut d = state.lock().unwrap();
    match action.as_str() {
        "current" => return Ok(Response::new(d.map.height.clone())),
        "apply" => {
            let next = d.preview.take().ok_or("没有待采用的预览")?;
            d.apply(next)
        }
        "undo" => {
            let prev = d.past.pop().ok_or("没有可撤销的操作")?;
            let old = std::mem::replace(&mut d.map, prev);
            d.future.push(old);
        }
        "redo" => {
            let next = d.future.pop().ok_or("没有可重做的操作")?;
            let old = std::mem::replace(&mut d.map, next);
            d.past.push(old);
        }
        "clear" => d.apply(Map::default()),
        _ => return Err("未知操作".into()),
    }
    d.preview = None;
    Ok(Response::new(d.map.height.clone()))
}
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn choose(ext: &str, save: bool) -> Result<Option<std::path::PathBuf>, String> {
    use std::os::windows::ffi::OsStringExt;
    use windows_sys::Win32::UI::Controls::Dialogs::*;
    let wide = |s: String| s.encode_utf16().collect::<Vec<_>>();
    let filter = wide(format!("AetherAtlas (*.{ext})\0*.{ext}\0\0"));
    let suffix = wide(format!("{ext}\0"));
    let mut file = vec![0u16; 32768];
    let mut cfg = OPENFILENAMEW {
        lStructSize: std::mem::size_of::<OPENFILENAMEW>() as u32,
        lpstrFilter: filter.as_ptr(),
        lpstrDefExt: suffix.as_ptr(),
        lpstrFile: file.as_mut_ptr(),
        nMaxFile: file.len() as u32,
        Flags: OFN_NOCHANGEDIR
            | OFN_PATHMUSTEXIST
            | if save {
                OFN_OVERWRITEPROMPT
            } else {
                OFN_FILEMUSTEXIST
            },
        ..Default::default()
    };
    // All UTF-16 buffers stay alive until the synchronous dialog returns.
    unsafe {
        if (if save {
            GetSaveFileNameW(&mut cfg)
        } else {
            GetOpenFileNameW(&mut cfg)
        }) == 0
        {
            return match CommDlgExtendedError() {
                0 => Ok(None),
                code => Err(format!("文件对话框错误 {code}")),
            };
        }
    }
    let end = file.iter().position(|v| *v == 0).ok_or("文件路径过长")?;
    let path = std::path::PathBuf::from(std::ffi::OsString::from_wide(&file[..end]));
    if save
        && !path
            .extension()
            .is_some_and(|x| x.eq_ignore_ascii_case(ext))
    {
        return Err(format!("请选择 .{ext} 文件"));
    }
    Ok(Some(path))
}
#[tauri::command]
async fn open_map(state: Desk<'_>) -> Result<Response, String> {
    let Some(path) = choose("aethermap", false)? else {
        return Ok(Response::new(vec![]));
    };
    if path.metadata().map_err(err)?.len() > 32 * 1024 * 1024 {
        return Err("文件超出首版支持范围".into());
    }
    let map = decode_map(&fs::read(path).map_err(err)?)?;
    let result = map.height.clone();
    *state.lock().unwrap() = Studio {
        map,
        ..Default::default()
    };
    Ok(Response::new(result))
}
fn decode_map(data: &[u8]) -> Result<Map, String> {
    let map: Map = serde_json::from_slice(data).map_err(err)?;
    if map.schema_version != "0.1" || map.height.len() != N * N {
        return Err("版本或地形尺寸不兼容".into());
    }
    for stroke in &map.strokes {
        stroke.validate()?
    }
    Ok(map)
}
#[tauri::command]
async fn save(state: Desk<'_>, png: Option<Vec<u8>>) -> Result<bool, String> {
    let (ext, data) = match png {
        Some(bytes) => ("png", bytes),
        None => (
            "aethermap",
            serde_json::to_vec(&state.lock().unwrap().map).map_err(err)?,
        ),
    };
    if data.len() > 32 * 1024 * 1024 {
        return Err("文件超出首版支持范围".into());
    }
    let Some(path) = choose(ext, true)? else {
        return Ok(false);
    };
    write_file(&path, ext, &data)?;
    Ok(true)
}
fn write_file(path: &std::path::Path, ext: &str, data: &[u8]) -> Result<(), String> {
    let temp = path.with_extension(format!("{ext}.{}.tmp", std::process::id()));
    let mut f = fs::File::create_new(&temp).map_err(err)?;
    let result = f.write_all(data).and_then(|_| f.sync_all());
    drop(f);
    if let Err(e) = result.and_then(|_| fs::rename(&temp, path)) {
        let _ = fs::remove_file(temp);
        return Err(err(e));
    }
    Ok(())
}
#[test]
fn map_file_roundtrip() {
    let path = std::env::temp_dir().join(format!(
        "群岛-{}-{}.aethermap",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    let mut map = Map::default();
    write_file(&path, "aethermap", &serde_json::to_vec(&map).unwrap()).unwrap();
    map.height = terrain::islands(1, 14, 1.);
    write_file(&path, "aethermap", &serde_json::to_vec(&map).unwrap()).unwrap();
    let loaded = decode_map(&fs::read(&path).unwrap()).unwrap();
    fs::remove_file(path).unwrap();
    assert_eq!(loaded.height, map.height);
    map.height.pop();
    assert!(decode_map(&serde_json::to_vec(&map).unwrap()).is_err());
}
#[tauri::command]
async fn globe(seed: u32, layout: u8, sea: i32, rough: u32, bathymetry: Option<bool>) -> Response {
    if !bathymetry.unwrap_or(false) {
        return Response::new(terrain::sample_grid::<3200, 1800>(
            seed,
            layout,
            sea.clamp(-60, 60),
            rough.min(180),
            false,
        ));
    }
    Response::new(terrain::globe(
        seed,
        layout,
        sea.clamp(-60, 60),
        rough.min(180),
    ))
}
#[tauri::command]
async fn world_preview(seed: u32, layout: u8, sea: i32, rough: u32) -> Response {
    Response::new(terrain::globe_grid::<800, 450>(
        seed,
        layout,
        sea.clamp(-60, 60),
        rough.min(180),
    ))
}
#[tauri::command]
async fn write_atlas(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<bool, String> {
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
        return Err("格式错误".into());
    };
    if data.len() > 96 * 1024 * 1024 {
        return Err("文件过大".into());
    }
    let ext = if data.starts_with(b"\x89PNG\r\n\x1a\n") {
        "png"
    } else {
        let doc: serde_json::Value = serde_json::from_slice(data).map_err(err)?;
        if doc["schema_version"] != "0.2" {
            return Err("无效的世界工程".into());
        }
        "aethermap"
    };
    let Some(path) = choose(ext, true)? else {
        return Ok(false);
    };
    write_file(&path, ext, data)?;
    if ext == "aethermap" {
        let _ = recent::remember(&app, path);
    }
    Ok(true)
}
#[tauri::command]
async fn read_atlas(
    app: tauri::AppHandle,
    recent_path: Option<std::path::PathBuf>,
) -> Result<Response, String> {
    let Some(path) = (match recent_path {
        Some(p) => Some(recent::resolve(&app, p)?),
        None => choose("aethermap", false)?,
    }) else {
        return Ok(Response::new(vec![]));
    };
    if path.metadata().map_err(err)?.len() > 96 * 1024 * 1024 {
        return Err("文件过大".into());
    }
    let bytes = fs::read(&path).map_err(err)?;
    if bytes.is_empty() {
        return Err("工程文件为空".into());
    }
    recent::stage(&app, path);
    Ok(Response::new(bytes))
}
#[tauri::command]
async fn export_companion(format: String, content: String) -> Result<bool, String> {
    if content.len() > 96 * 1024 * 1024 {
        return Err("导出内容过大".into());
    }
    match format.as_str() {
        "svg" if content.starts_with("<svg ") => {}
        "json" if content.starts_with('{') => {}
        _ => return Err("不支持的导出类型".into()),
    }
    let Some(path) = choose(&format, true)? else {
        return Ok(false);
    };
    write_file(&path, &format, content.as_bytes())?;
    Ok(true)
}
fn main() {
    tauri::Builder::default()
        .manage(Mutex::new(Studio::default()))
        .manage(recent::History::default())
        .invoke_handler(tauri::generate_handler![
            reference,
            preview,
            change,
            open_map,
            save,
            globe,
            world_preview,
            recent::recent_worlds,
            recent::edit_recent,
            recent::accept_world,
            write_atlas,
            read_atlas,
            export_companion
        ])
        .run(tauri::generate_context!())
        .expect("AetherAtlas startup");
}
