-- Superior Niko: whether its AI may read what a person's linked app calls private. Null until they have been asked; Niko
-- itself shows it to them either way. Only adds a column.
alter table linked_apps add column if not exists private_ai boolean;
