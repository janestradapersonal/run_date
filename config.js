// =====================================================================
// SOCIAL RACE · Configuración
// Si supabaseUrl está vacío, la web funciona en MODO DEMO (datos solo en este móvil).
// =====================================================================
window.RUNDATE_CONFIG = {
  supabaseUrl: "https://xpgwfnyrxppssxxbuioh.supabase.co",
  supabaseAnonKey: "sb_publishable_k_sM0JsBhEWiOS8gefmN4Q_uUyXxVkp",

  // Solo se usan en MODO DEMO (en producción mandan los valores de la tabla courses)
  demo: {
    courses: [
      { id: "mar", name: "Passeig Marítim", sport: "run", distance_m: 2100, start_key: "75eb7b929449", finish_key: "37a0aec796ca",
        start_label: "Hotel Vela", finish_label: "Final del Passeig Marítim", min_pace_s_km: 150 },
      { id: "tibidabo", name: "Subida al Tibidabo", sport: "bike", distance_m: 4500, start_key: "f84196128d6d", finish_key: "ebf1f935f813",
        start_label: "Salida de la subida", finish_label: "Cima del Tibidabo", min_pace_s_km: 60 },
    ],
  },
};
