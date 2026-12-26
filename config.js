// Configuração do álbum em servidor (acesso por link secreto, sem login).
// Preencha com os dados do projeto Supabase (Project Settings > API).
// A anon key é pública por design. Como não há login, quem tiver o
// link do álbum consegue ver e adicionar fotos: não compartilhe o link.
window.ALBUM_CONFIG = {
  SUPABASE_URL: "https://mwncajazgsxpuvcybqqs.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_Axa3ywOJzzAZ0JAQLcmS_Q_iLcO96tv",
  BUCKET: "album-fotos",
  NAME_A: "Denilson",
  NAME_B: "Jéssica",
  WEDDING_DATE: "2026-11-25",
  DATING_DAY_MONTH: "12-26" // aniversário de namoro: 26/12
};
