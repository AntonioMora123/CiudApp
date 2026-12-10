
USE ciudapp;

-- =====================================
-- ROLES
-- =====================================

INSERT INTO roles
(id_rol, nombre, descripcion)
VALUES
(1, 'Ciudadano',
 'Registra y consulta sus propios reportes'),

(2, 'Usuario autorizado',
 'Consulta reportes y actualiza sus estados');

-- =====================================
-- SEDES
-- =====================================

INSERT INTO sedes (nombre)
VALUES
('Salamanca'),
('Irapuato'),
('Yuriria');

-- =====================================
-- ESTADOS
-- =====================================

INSERT INTO estados
(id_estado, nombre, descripcion)
VALUES
(1, 'Reportado',
 'Reporte registrado en el sistema'),

(2, 'Recibido',
 'Reporte recibido por el personal autorizado'),

(3, 'En proceso',
 'Reporte que se encuentra en atención'),

(4, 'Resuelto',
 'Reporte cuya atención ha concluido');

-- =====================================
-- CATEGORIAS PROVISIONALES
-- =====================================

INSERT INTO categorias (nombre, descripcion)
VALUES
('Infraestructura',
 'Problemas en edificios e instalaciones'),

('Servicios',
 'Problemas relacionados con servicios universitarios'),

('Limpieza',
 'Problemas de limpieza y mantenimiento'),

('Iluminacion',
 'Fallas de iluminacion'),

('Conectividad',
 'Problemas de internet y conectividad'),

('Seguridad',
 'Situaciones relacionadas con seguridad'),

('Otros',
 'Incidencias de otras categorias');
