// Evita que se abra una consola junto a la ventana en las versiones de producción.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    gestion_transportes_lib::run()
}
