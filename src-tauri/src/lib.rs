pub mod commands;
pub mod converters;
pub mod errors;
pub mod models;
pub mod parsers;

use std::sync::{atomic::AtomicBool, Arc};

pub struct DecodeCancel(pub Arc<AtomicBool>);
pub use commands::texture::Kn5Cache;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_window_state::Builder::new().build())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(DecodeCancel(Arc::new(AtomicBool::new(false))))
        .manage(Kn5Cache::default())
        .invoke_handler(tauri::generate_handler![
            commands::scan::scan_mod_folder,
            commands::banner_library::scan_banner_library,
            commands::banner_library::save_banner_recipe,
            commands::banner_library::load_banner_recipe,
            commands::banner_library::default_banner_folder,
            commands::banner_render::render_banner,
            commands::banner_render::detect_texture_boards,
            commands::banner_cover::cover_sponsor,
            commands::banner_cover::find_sign,
            commands::banner_flags::list_flag_presets,
            commands::banner_cache::keep_banner_render,
            commands::banner_cache::save_banner_to_library,
            commands::banner_cache::clear_banner_previews,
            commands::decode::decode_mod_textures,
            commands::decode::cancel_decode,
            commands::extract::extract_textures,
            commands::extract::backup_replacements,
            commands::track_hero::list_track_hero_images,
            commands::track_hero::get_track_hero_image,
            commands::track_hero::extract_track_hero_image,
            commands::track_hero::preview_replacement_image,
            commands::track_hero::load_replacement_full,
            commands::track_hero::read_car_preview,
            commands::import::scan_import_folder,
            commands::repack::repack_mod,
            commands::texture::get_kn5_texture,
            commands::texture::get_skin_texture,
            commands::texture::clear_kn5_cache,
            commands::enhance::enhance_texture,
            commands::enhance::enhance_extracted_textures,
            commands::ac_detect::detect_ac_install,
            commands::ac_detect::validate_ac_folder,
            commands::ac_detect::list_ac_content,
            commands::ac_detect::list_ac_cars,
            commands::test_in_game::list_track_layouts,
            commands::test_in_game::test_in_game,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
