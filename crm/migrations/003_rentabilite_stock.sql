create table if not exists rentabilite_mois (
  mois char(7) primary key check (mois ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  ca_restos numeric(10,2) not null default 0,
  ca_particuliers numeric(10,2) not null default 0,
  ca_autre numeric(10,2) not null default 0,
  cout_matieres numeric(10,2) not null default 0,
  cout_emballages numeric(10,2) not null default 0,
  cout_livraison numeric(10,2) not null default 0,
  loyer numeric(10,2) not null default 0,
  energie numeric(10,2) not null default 0,
  assurance numeric(10,2) not null default 0,
  compta numeric(10,2) not null default 0,
  salaires numeric(10,2) not null default 0,
  vehicule numeric(10,2) not null default 0,
  autres numeric(10,2) not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists ingredients (
  id serial primary key,
  nom text not null,
  unite text not null default 'unité',
  quantite numeric(10,2) not null default 0,
  seuil numeric(10,2) not null default 0,
  prix_unitaire numeric(10,2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into ingredients (nom, unite) values
  ('Mascarpone', 'kg'),
  ('Crème liquide', 'L'),
  ('Œufs', 'pièce'),
  ('Sucre', 'kg'),
  ('Sucre vanillé', 'sachet'),
  ('Biscuits cuillère', 'paquet'),
  ('Oreo', 'paquet'),
  ('Spéculoos Lotus', 'paquet'),
  ('Daim', 'paquet'),
  ('Kinder Bueno', 'paquet'),
  ('Kinder Bueno White', 'paquet'),
  ('Nutella', 'kg'),
  ('M&M''s', 'paquet'),
  ('KitKat', 'paquet'),
  ('Raffaello', 'boîte'),
  ('Chocolat', 'kg'),
  ('Pots', 'unité'),
  ('Couvercles', 'unité'),
  ('Cuillères', 'unité'),
  ('Étiquettes', 'unité');
