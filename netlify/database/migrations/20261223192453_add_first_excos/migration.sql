INSERT INTO "excos" ("email", "name", "code", "title") VALUES
	('richardchidinma18@gmail.com', 'Ahaotu Divine Chidinma', '001', 'President'),
	('ayodejioh@gmail.com', 'Onigbogi Ayodeji Habeeblahi', '002', 'Vice President')
ON CONFLICT DO NOTHING;
