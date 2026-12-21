create table contacts (
  id serial primary key,
  nom text not null,
  enseigne text not null default '',
  statut text not null default 'À contacter',
  contact text not null default '',
  telephone text not null default '',
  adresse text not null default '',
  cp text not null default '',
  ville text not null default '',
  jours_livraison text not null default '',
  ca_mensuel numeric(10, 2),
  prochaine_relance date,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table interactions (
  id serial primary key,
  contact_id integer not null references contacts (id) on delete cascade,
  date date not null default current_date,
  type text not null default 'Note',
  texte text not null default '',
  created_at timestamptz not null default now()
);

create index interactions_contact_idx on interactions (contact_id, date desc);
create index contacts_relance_idx on contacts (prochaine_relance);

insert into contacts (nom, enseigne, statut, telephone, adresse, cp, ville) values
  ('Chicken Spot Paris 15e', 'Chicken Spot', 'Client', '09 55 30 73 71', '88 Rue Castagnary', '75015', 'Paris'),
  ('Chicken Spot Ivry-sur-Seine', 'Chicken Spot', 'Client', '09 66 26 04 74', '6 Avenue Jean Jaurès', '94200', 'Ivry-sur-Seine'),
  ('Chicken Spot Villejuif', 'Chicken Spot', 'Client', '01 46 86 59 07', '151 Rue de Chevilly', '94800', 'Villejuif'),
  ('Chicken Spot Alfortville', 'Chicken Spot', 'Client', '', '112 Rue Étienne Dolet', '94140', 'Alfortville'),
  ('Chicken Spot Fresnes', 'Chicken Spot', 'Client', '01 79 86 27 92', '1-3 Rue Juliette Drouet', '94260', 'Fresnes'),
  ('My French Factory', 'Cantine / entreprise', 'Client', '', '', '', ''),
  ('My French Cantine', 'Cantine / entreprise', 'Client', '', '', '', ''),
  ('Snack Mania', 'Autre resto', 'Client', '', '', '', ''),
  ('L''épicerie', 'Autre resto', 'Client', '', '', '', '');
