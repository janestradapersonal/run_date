// =====================================================================
// RUN DATE · Configuración
// Mientras supabaseUrl esté vacío, la web funciona en MODO DEMO
// (los datos se guardan solo en tu móvil, para probar).
// Cuando crees el proyecto en Supabase, pega aquí la URL y la clave pública.
// =====================================================================
window.RUNDATE_CONFIG = {
  supabaseUrl: "",          // ej: "https://abcdxyz.supabase.co"
  supabaseAnonKey: "",      // Project Settings → API → anon / publishable key

  // Solo se usan en MODO DEMO (en producción mandan los valores de la tabla settings)
  demo: {
    courseName: "Hotel Vela → Final del Passeig Marítim",
    distanceM: 2100,
    startKey: "75eb7b929449",
    finishKey: "37a0aec796ca",
    minPaceSKm: 150,
  },
};
