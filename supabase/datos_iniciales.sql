-- Datos iniciales: las 9 escuelas con su línea de base 2026.
-- Ejecutar una sola vez, después de schema.sql.
insert into public.escuelas (id, nombre, corto, orden, base2026_padron, base2026_estado, req, notas) values
  ('cae',         'Club Atlético Estudiantes de Paraná',          'CAE',          1, 26, 'Cumple',    '{"registro": true, "rendicion2026": true}',  ''),
  ('concordia',   'Concordia Golf Club',                          'Concordia',    2, 25, 'Cumple',    '{"registro": true, "rendicion2026": true}',  ''),
  ('lapaz',       'Golf Club Social La Paz',                      'La Paz',       3, 13, 'Cumple',    '{"registro": true, "rendicion2026": true}',  ''),
  ('losbretes',   'Club de Campo Los Bretes',                     'Los Bretes',   4, 22, 'No cumple', '{"registro": true, "rendicion2026": false}', 'Plan especial: reunión en febrero, carta + plan de regularización, clínica itinerante en marzo.'),
  ('sansalvador', 'Club Ciclista Unidos San Salvador',            'San Salvador', 5,  9, 'Parcial',   '{"registro": true, "rendicion2026": false}', ''),
  ('santaelena',  'Santa Elena',                                  'Santa Elena',  6,  9, 'Parcial',   '{"registro": true, "rendicion2026": false}', ''),
  ('cucu',        'Club Universitario (Concepción del Uruguay)',  'CUCU',         7,  9, 'Parcial',   '{"registro": true, "rendicion2026": true}',  ''),
  ('lascolinas',  'Las Colinas Golf',                             'Las Colinas',  8,  6, 'Parcial',   '{"registro": true, "rendicion2026": true}',  ''),
  ('villaelisa',  'Termas Villa Elisa',                           'Villa Elisa',  9,  5, 'Parcial',   '{"registro": true, "rendicion2026": true}',  '')
on conflict (id) do nothing;

-- Después de registrarte en la app, convertite en administrador (cambiá el email):
-- update public.perfiles set rol = 'admin' where email = 'tu-email@ejemplo.com';
