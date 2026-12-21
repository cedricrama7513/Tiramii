create table if not exists ca_clients (
  contact_id integer not null references contacts(id) on delete cascade,
  mois char(7) not null check (mois ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  montant numeric(10,2) not null check (montant >= 0),
  updated_at timestamptz not null default now(),
  primary key (contact_id, mois)
);

create index if not exists ca_clients_mois_idx on ca_clients (mois);
