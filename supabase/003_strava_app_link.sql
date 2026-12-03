-- RUN DATE · Migración 003: aceptar enlaces de "Compartir perfil" de la app de Strava (https://strava.app.link/...)
alter table runners drop constraint if exists runners_strava_check;
alter table runners add constraint runners_strava_check check (
  strava is null
  or strava like 'https://www.strava.com/%'
  or strava like 'https://strava.app.link/%'
);
