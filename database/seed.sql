USE puja_planner;
INSERT INTO ZONE(zone_name) VALUES('North Kolkata'),('South Kolkata'),('Central Kolkata'),('Salt Lake');
INSERT INTO PANDAL(zone_id,pandal_name,location_address,max_capacity) VALUES
(2,'Chetla Agrani','Chetla, Kolkata 700027',600),(2,'Suruchi Sangha','New Alipore, Kolkata 700029',800),
(2,'Deshapriya Park','Rash Behari Ave, Kolkata 700029',900),(1,'Bagbazar Sarbojanin','Bagbazar, Kolkata 700003',700),
(3,'College Square','College St, Kolkata 700073',750),(4,'Sreebhumi Sporting','Lake Town, Kolkata 700089',850);
INSERT INTO EMERGENCY_EXIT(pandal_id,exit_location) SELECT pandal_id,'Main gate side lane' FROM PANDAL UNION ALL SELECT pandal_id,'Rear service exit' FROM PANDAL;
-- Register users in the app, then promote: UPDATE VISITOR SET role='ADMIN' WHERE phone='<your phone>';
