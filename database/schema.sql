
CREATE DATABASE IF NOT EXISTS ciudapp
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;

USE ciudapp;

-- =====================================
-- 1. ROLES
-- =====================================

CREATE TABLE roles (
    id_rol INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL UNIQUE,
    descripcion VARCHAR(255)
);

-- =====================================
-- 2. USUARIOS
-- =====================================

CREATE TABLE usuarios (
    id_usuario INT AUTO_INCREMENT PRIMARY KEY,
    id_rol INT NOT NULL DEFAULT 1,
    nombre VARCHAR(150) NOT NULL,
    correo VARCHAR(150) NOT NULL UNIQUE,
    contrasena_hash VARCHAR(255) NOT NULL,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    fecha_registro DATETIME NOT NULL
        DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (id_rol)
        REFERENCES roles(id_rol)
        ON DELETE RESTRICT
);

-- =====================================
-- 3. SEDES UNIVERSITARIAS
-- =====================================

CREATE TABLE sedes (
    id_sede INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL UNIQUE,
    activo BOOLEAN NOT NULL DEFAULT TRUE
);

-- =====================================
-- 4. CATEGORIAS
-- =====================================

CREATE TABLE categorias (
    id_categoria INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL UNIQUE,
    descripcion VARCHAR(255),
    activo BOOLEAN NOT NULL DEFAULT TRUE
);

-- =====================================
-- 5. ESTADOS
-- =====================================

CREATE TABLE estados (
    id_estado INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL UNIQUE,
    descripcion VARCHAR(255)
);

-- =====================================
-- 6. REPORTES
-- =====================================

CREATE TABLE reportes (
    id_reporte INT AUTO_INCREMENT PRIMARY KEY,
    folio VARCHAR(50) NOT NULL UNIQUE,

    id_usuario INT NOT NULL,
    id_categoria INT NOT NULL,
    id_sede INT NOT NULL,
    id_estado INT NOT NULL DEFAULT 1,

    titulo VARCHAR(150) NOT NULL,
    descripcion TEXT NOT NULL,
    ubicacion VARCHAR(255) NOT NULL,

    latitud DECIMAL(10,7),
    longitud DECIMAL(10,7),
    croquis_x DECIMAL(5,2),
    croquis_y DECIMAL(5,2),

    ubicacion_confirmada BOOLEAN NOT NULL,

    fecha_creacion DATETIME NOT NULL
        DEFAULT CURRENT_TIMESTAMP,

    fecha_actualizacion DATETIME NOT NULL
        DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    fecha_resolucion DATETIME NULL,

    FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario)
        ON DELETE RESTRICT,

    FOREIGN KEY (id_categoria)
        REFERENCES categorias(id_categoria)
        ON DELETE RESTRICT,

    FOREIGN KEY (id_sede)
        REFERENCES sedes(id_sede)
        ON DELETE RESTRICT,

    FOREIGN KEY (id_estado)
        REFERENCES estados(id_estado)
        ON DELETE RESTRICT,

    CHECK (CHAR_LENGTH(TRIM(titulo)) > 0),

    CHECK (CHAR_LENGTH(TRIM(descripcion)) > 0),

    CHECK (CHAR_LENGTH(TRIM(ubicacion)) > 0),

    CHECK (ubicacion_confirmada = TRUE),

    CHECK (latitud BETWEEN -90 AND 90),

    CHECK (longitud BETWEEN -180 AND 180),

    CHECK (
        (latitud IS NULL AND longitud IS NULL)
        OR
        (latitud IS NOT NULL AND longitud IS NOT NULL)
    ),

    INDEX idx_reportes_usuario_fecha (
        id_usuario, fecha_creacion
    ),

    INDEX idx_reportes_estado_fecha (
        id_estado, fecha_creacion
    )
);

-- =====================================
-- 7. EVIDENCIAS
-- =====================================

CREATE TABLE evidencias (
    id_evidencia INT AUTO_INCREMENT PRIMARY KEY,
    id_reporte INT NOT NULL,

    nombre_original VARCHAR(255) NOT NULL,
    nombre_archivo VARCHAR(255) NOT NULL UNIQUE,
    ruta_archivo VARCHAR(500) NOT NULL,
    tipo_mime VARCHAR(100) NOT NULL,
    tamano_bytes INT UNSIGNED NOT NULL,

    fecha_subida DATETIME NOT NULL
        DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (id_reporte)
        REFERENCES reportes(id_reporte)
        ON DELETE RESTRICT,

    CHECK (tamano_bytes BETWEEN 1 AND 5242880)
);

-- =====================================
-- 8. HISTORIAL DE REPORTES
-- =====================================

CREATE TABLE historial_reportes (
    id_historial INT AUTO_INCREMENT PRIMARY KEY,

    id_reporte INT NOT NULL,
    id_usuario INT NOT NULL,

    id_estado_anterior INT NULL,
    id_estado_nuevo INT NOT NULL,

    comentario VARCHAR(500),

    fecha_cambio DATETIME NOT NULL
        DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (id_reporte)
        REFERENCES reportes(id_reporte)
        ON DELETE RESTRICT,

    FOREIGN KEY (id_usuario)
        REFERENCES usuarios(id_usuario)
        ON DELETE RESTRICT,

    FOREIGN KEY (id_estado_anterior)
        REFERENCES estados(id_estado)
        ON DELETE RESTRICT,

    FOREIGN KEY (id_estado_nuevo)
        REFERENCES estados(id_estado)
        ON DELETE RESTRICT
);

-- =====================================
-- 9. SESIONES
-- Compatible con express-mysql-session
-- =====================================

CREATE TABLE sesiones (
    session_id VARCHAR(128)
        COLLATE utf8mb4_bin NOT NULL,

    expires INT UNSIGNED NOT NULL,

    data MEDIUMTEXT
        COLLATE utf8mb4_bin,

    PRIMARY KEY (session_id)
);
